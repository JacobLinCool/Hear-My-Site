import {
  MESSAGE_CHANNEL,
  OFFSCREEN_DOCUMENT_PATH,
  createInitialState,
  isExtensionCommand,
  isStateUpdateMessage,
  type CommandResult,
  type ExtensionCommand,
  type OffscreenCommand,
  type PublicStateUpdateMessage,
  type StartTranscriptionInput,
  type TranscriptQuery,
  type TranscriptQueryResult,
  type TranscriptState,
  type TranscriptionProvider,
} from '../src/contracts';
import {
  SETTINGS_STORAGE_KEY,
  STATE_STORAGE_KEY,
  SettingsValidationError,
  parseStoredSettings,
  resolveTranscriptionOptions,
  validateCredential,
} from '../src/settings';
import { canAccessSession } from '../src/session-access';
import { queryTranscriptState } from 'hear-my-site/adapter';

let creatingOffscreenDocument: Promise<void> | null = null;

export default defineBackground({
  type: 'module',
  main() {
    chrome.runtime.onInstalled.addListener(() => void initializeState());
    chrome.runtime.onStartup.addListener(() => void reconcileInterruptedSession());

    chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
      if (isStateUpdateMessage(message)) {
        void persistAndBroadcastState(message.state).then(() => sendResponse({ ok: true }));
        return true;
      }
      if (!isExtensionCommand(message)) return undefined;
      void handleExtensionCommand(message, sender).then(sendResponse);
      return true;
    });

  },
});

async function handleExtensionCommand(
  command: ExtensionCommand,
  sender: chrome.runtime.MessageSender,
): Promise<CommandResult> {
  try {
    switch (command.command) {
      case 'start': {
        const tabId = sender.tab?.id ?? command.tabId;
        if (tabId === undefined) {
          return failure('TAB_NOT_FOUND', 'No browser tab is available to transcribe.');
        }
        return await startTranscription({
          tabId,
          ...(command.input ? { input: command.input } : {}),
          ...(command.streamId ? { streamId: command.streamId } : {}),
        });
      }
      case 'get':
        return await getTranscript(command.input, sender.tab?.id);
      case 'stop':
        return await stopTranscription(sender.tab?.id);
    }
  } catch (error) {
    if (error instanceof SettingsValidationError) {
      return failure(error.code, error.message);
    }
    return failure('UNEXPECTED_ERROR', safeErrorMessage(error));
  }
}

async function startTranscription(args: {
  tabId: number;
  input?: StartTranscriptionInput;
  streamId?: string;
}): Promise<CommandResult> {
  const currentState = await readStoredState();
  if (currentState.status === 'starting' || currentState.status === 'transcribing') {
    if (currentState.tabId === args.tabId) {
      return success(
        'ALREADY_RUNNING',
        'Transcription is already running for this tab.',
        summarizeState(currentState),
      );
    }
    return failure(
      'ANOTHER_TAB_IS_ACTIVE',
      'Stop the current transcription before starting another tab.',
      summarizeState(currentState),
    );
  }

  const settings = await readSettings();
  const options = resolveTranscriptionOptions(settings, args.input);
  if (options.provider !== settings.provider) {
    throw new SettingsValidationError(
      'PROVIDER_CREDENTIAL_MISMATCH',
      `Open the Hear My Browser popup and configure ${providerName(options.provider)} before starting.`,
    );
  }
  const credential =
    options.provider === 'web-speech'
      ? undefined
      : validateCredential(options.provider, settings.apiKey);
  let streamId = args.streamId;

  if (!streamId) {
    try {
      streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: args.tabId });
    } catch {
      return failure(
        'USER_GESTURE_REQUIRED',
        'The browser requires a user gesture to capture tab audio. Open the Hear My Browser popup, start listening, then call this tool again.',
      );
    }
  }

  const tab = await chrome.tabs.get(args.tabId);
  await ensureOffscreenDocument();
  const offscreenCommand: OffscreenCommand = {
    channel: MESSAGE_CHANNEL,
    target: 'offscreen',
    command: 'start',
    payload: {
      streamId,
      ...(credential ? { credential } : {}),
      tabId: args.tabId,
      tabTitle: tab.title ?? null,
      options,
    },
  };

  const result = (await chrome.runtime.sendMessage(offscreenCommand)) as CommandResult<TranscriptState>;
  if (result.data) await persistAndBroadcastState(result.data);
  if (!result.ok) await closeOffscreenDocument();
  return result;
}

function providerName(provider: TranscriptionProvider): string {
  if (provider === 'gemini') return 'Gemini';
  return provider === 'openai' ? 'OpenAI' : 'Chrome Web Speech';
}

async function getTranscript(
  input: TranscriptQuery = {},
  requestingTabId?: number,
): Promise<CommandResult<TranscriptQueryResult>> {
  const state = await readStoredState();
  if (!canAccessSession(state, requestingTabId)) return tabSessionMismatch();

  const offscreenDocumentExists = await hasOffscreenDocument();
  if (offscreenDocumentExists && requestingTabId !== undefined && state.tabId === null) {
    return success('TRANSCRIPT_READY', 'Transcript state retrieved.', queryTranscriptState(state, input));
  }
  if (offscreenDocumentExists) {
    const command: OffscreenCommand = {
      channel: MESSAGE_CHANNEL,
      target: 'offscreen',
      command: 'get',
      input,
    };
    return (await chrome.runtime.sendMessage(command)) as CommandResult<TranscriptQueryResult>;
  }

  return success('TRANSCRIPT_READY', 'Transcript state retrieved.', queryTranscriptState(state, input));
}

async function stopTranscription(requestingTabId?: number): Promise<CommandResult> {
  const state = await readStoredState();
  if (!canAccessSession(state, requestingTabId)) return tabSessionMismatch();

  const offscreenDocumentExists = await hasOffscreenDocument();
  if (offscreenDocumentExists && requestingTabId !== undefined && state.tabId === null) {
    return failure(
      'SESSION_STARTING',
      'The transcription session is still establishing its tab ownership.',
    );
  }
  if (!offscreenDocumentExists) {
    return success('ALREADY_STOPPED', 'No transcription session is active.', summarizeState(state));
  }

  const command: OffscreenCommand = {
    channel: MESSAGE_CHANNEL,
    target: 'offscreen',
    command: 'stop',
  };
  const result = (await chrome.runtime.sendMessage(command)) as CommandResult<TranscriptState>;
  if (result.data) await persistAndBroadcastState(result.data);
  await closeOffscreenDocument();
  return result;
}

async function ensureOffscreenDocument(): Promise<void> {
  if (await hasOffscreenDocument()) return;
  if (creatingOffscreenDocument) return creatingOffscreenDocument;

  creatingOffscreenDocument = chrome.offscreen.createDocument({
    url: OFFSCREEN_DOCUMENT_PATH,
    reasons: [chrome.offscreen.Reason.USER_MEDIA],
    justification: 'Capture and transcribe tab audio after the extension popup closes.',
  });

  try {
    await creatingOffscreenDocument;
  } finally {
    creatingOffscreenDocument = null;
  }
}

async function hasOffscreenDocument(): Promise<boolean> {
  const documentUrl = chrome.runtime.getURL(OFFSCREEN_DOCUMENT_PATH);
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [documentUrl],
  });
  return contexts.length > 0;
}

async function closeOffscreenDocument(): Promise<void> {
  if (await hasOffscreenDocument()) await chrome.offscreen.closeDocument();
}

async function persistAndBroadcastState(state: TranscriptState): Promise<void> {
  await chrome.storage.session.set({ [STATE_STORAGE_KEY]: state });
  await updateBadge(state);
  const message: PublicStateUpdateMessage = {
    channel: MESSAGE_CHANNEL,
    target: 'clients',
    event: 'state-update',
    state,
  };
  try {
    await chrome.runtime.sendMessage(message);
  } catch {
    // The popup is intentionally ephemeral and may not be listening.
  }
}

async function updateBadge(state: TranscriptState): Promise<void> {
  if (state.tabId === null) return;
  const active = state.status === 'starting' || state.status === 'transcribing';
  await chrome.action.setBadgeBackgroundColor({ color: '#ef5a47', tabId: state.tabId });
  await chrome.action.setBadgeText({ text: active ? 'LIVE' : '', tabId: state.tabId });
  await chrome.action.setTitle({
    title: active ? 'Hear My Browser — transcribing' : 'Open Hear My Browser',
    tabId: state.tabId,
  });
}

async function initializeState(): Promise<void> {
  const existing = await chrome.storage.session.get(STATE_STORAGE_KEY);
  if (!existing[STATE_STORAGE_KEY]) {
    await chrome.storage.session.set({ [STATE_STORAGE_KEY]: createInitialState() });
  }
}

async function reconcileInterruptedSession(): Promise<void> {
  const state = await readStoredState();
  if (
    (state.status === 'starting' || state.status === 'transcribing' || state.status === 'stopping') &&
    !(await hasOffscreenDocument())
  ) {
    const now = new Date().toISOString();
    await persistAndBroadcastState({
      ...state,
      status: 'error',
      stoppedAt: now,
      interim: '',
      error: {
        code: 'SESSION_INTERRUPTED',
        message: 'The browser closed the active audio session.',
        occurredAt: now,
      },
    });
  }
}

async function readSettings() {
  const stored = await chrome.storage.local.get(SETTINGS_STORAGE_KEY);
  return parseStoredSettings(stored[SETTINGS_STORAGE_KEY]);
}

async function readStoredState(): Promise<TranscriptState> {
  const stored = await chrome.storage.session.get(STATE_STORAGE_KEY);
  const state = stored[STATE_STORAGE_KEY];
  return isTranscriptState(state) ? state : createInitialState();
}

function isTranscriptState(value: unknown): value is TranscriptState {
  return (
    typeof value === 'object' &&
    value !== null &&
    'status' in value &&
    'segments' in value &&
    Array.isArray((value as { segments: unknown }).segments)
  );
}

function summarizeState(state: TranscriptState) {
  return {
    status: state.status,
    sessionId: state.sessionId,
    tabId: state.tabId,
    startedAt: state.startedAt,
    stoppedAt: state.stoppedAt,
    segmentCount: state.segments.length,
    latestSegmentId: state.nextSegmentId - 1,
    connectionCount: state.connectionCount,
    error: state.error,
  };
}

function success<T>(code: string, message: string, data: T): CommandResult<T> {
  return { ok: true, code, message, data };
}

function failure<T = never>(code: string, message: string, data?: T): CommandResult<T> {
  return data === undefined ? { ok: false, code, message } : { ok: false, code, message, data };
}

function tabSessionMismatch(): CommandResult<never> {
  return failure(
    'TAB_SESSION_MISMATCH',
    'This page can only access a transcription session created for the same tab.',
  );
}

function safeErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) return 'An unexpected extension error occurred.';
  return error.message.replace(/key=[^&\s]+/giu, 'key=[redacted]');
}
