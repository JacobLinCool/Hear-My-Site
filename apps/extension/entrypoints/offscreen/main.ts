import {
  TranscriptionSession,
  queryTranscriptState,
  type TranscriptState as CoreTranscriptState,
} from 'hear-my-site/adapter';
import {
  MESSAGE_CHANNEL,
  createInitialState,
  isOffscreenCommand,
  type CommandResult,
  type OffscreenCommand,
  type StartOffscreenPayload,
  type StateUpdateMessage,
  type TranscriptState,
} from '../../src/contracts';

interface ActiveSession {
  session: TranscriptionSession;
  media: MediaStream;
  playbackContext: AudioContext;
  playbackSource: MediaStreamAudioSourceNode;
  unsubscribe: () => void;
  tabId: number;
  tabTitle: string | null;
}

let activeSession: ActiveSession | null = null;
let lastState = createInitialState();
let fatalCleanupStarted = false;

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (!isOffscreenCommand(message)) return undefined;
  void handleCommand(message).then(sendResponse);
  return true;
});

async function handleCommand(command: OffscreenCommand): Promise<CommandResult> {
  switch (command.command) {
    case 'start':
      return startTranscription(command.payload);
    case 'get': {
      const result = activeSession?.session.getTranscript(command.input);
      return result ?? success(
        'TRANSCRIPT_READY',
        'Transcript state retrieved.',
        queryTranscriptState(lastState, command.input),
      );
    }
    case 'stop':
      return stopTranscription();
  }
}

async function startTranscription(
  payload: StartOffscreenPayload,
): Promise<CommandResult<TranscriptState>> {
  if (activeSession) {
    return failure('SESSION_ACTIVE', 'A transcription session is already active.', lastState);
  }

  let media: MediaStream | null = null;
  let playbackContext: AudioContext | null = null;
  let session: TranscriptionSession | null = null;
  try {
    media = await navigator.mediaDevices.getUserMedia({
      audio: {
        mandatory: {
          chromeMediaSource: 'tab',
          chromeMediaSourceId: payload.streamId,
        },
      } as MediaTrackConstraints,
      video: false,
    });

    playbackContext = new AudioContext({ latencyHint: 'interactive' });
    const playbackSource = playbackContext.createMediaStreamSource(media);
    playbackSource.connect(playbackContext.destination);
    if (playbackContext.state !== 'running') await playbackContext.resume();

    session = new TranscriptionSession({
      workletUrl: chrome.runtime.getURL('/audio-worklet.js'),
      ...(payload.credential ? { credential: payload.credential } : {}),
      options: payload.options,
    });
    session.addAudioSource(media, { id: 'tab-capture', owned: true });
    const unsubscribe = session.subscribe((state) => {
      lastState = extensionState(state, payload.tabId, payload.tabTitle);
      void publishState();
      if (state.status === 'error') void cleanupAfterFatalError();
    });

    activeSession = {
      session,
      media,
      playbackContext,
      playbackSource,
      unsubscribe,
      tabId: payload.tabId,
      tabTitle: payload.tabTitle,
    };
    fatalCleanupStarted = false;

    const result = await session.start();
    if (!result.ok) {
      await cleanupActiveSession();
      return failure(result.code, result.message, lastState);
    }
    return success(result.code, result.message, lastState);
  } catch (error) {
    if (session) await session.destroy().catch(() => undefined);
    for (const track of media?.getTracks() ?? []) track.stop();
    if (playbackContext && playbackContext.state !== 'closed') {
      await playbackContext.close().catch(() => undefined);
    }
    const message = safeErrorMessage(error, payload.credential?.value);
    lastState = {
      ...lastState,
      tabId: payload.tabId,
      tabTitle: payload.tabTitle,
      status: 'error',
      stoppedAt: new Date().toISOString(),
      interim: '',
      error: {
        code: 'CAPTURE_START_FAILED',
        message,
        occurredAt: new Date().toISOString(),
      },
    };
    await publishState();
    return failure('CAPTURE_START_FAILED', message, lastState);
  }
}

async function stopTranscription(): Promise<CommandResult<TranscriptState>> {
  const active = activeSession;
  if (!active) {
    return success('ALREADY_STOPPED', 'No transcription session is active.', lastState);
  }
  const result = await active.session.stop();
  await cleanupActiveSession();
  return result.ok
    ? success(result.code, result.message, lastState)
    : failure(result.code, result.message, lastState);
}

async function cleanupAfterFatalError(): Promise<void> {
  if (fatalCleanupStarted) return;
  fatalCleanupStarted = true;
  await cleanupActiveSession();
}

async function cleanupActiveSession(): Promise<void> {
  const active = activeSession;
  activeSession = null;
  if (!active) return;
  active.unsubscribe();
  await active.session.destroy().catch(() => undefined);
  active.playbackSource.disconnect();
  if (active.playbackContext.state !== 'closed') {
    await active.playbackContext.close().catch(() => undefined);
  }
}

function extensionState(
  state: CoreTranscriptState,
  tabId: number,
  tabTitle: string | null,
): TranscriptState {
  return { ...state, tabId, tabTitle };
}

async function publishState(): Promise<void> {
  const message: StateUpdateMessage = {
    channel: MESSAGE_CHANNEL,
    target: 'background',
    event: 'state-update',
    state: lastState,
  };
  try {
    await chrome.runtime.sendMessage(message);
  } catch {
    // The service worker will reconcile the interrupted offscreen session.
  }
}

function success<T>(code: string, message: string, data: T): CommandResult<T> {
  return { ok: true, code, message, data };
}

function failure<T>(code: string, message: string, data?: T): CommandResult<T> {
  return data === undefined ? { ok: false, code, message } : { ok: false, code, message, data };
}

function safeErrorMessage(error: unknown, credential?: string): string {
  const message = error instanceof Error ? error.message : 'The tab audio session could not start.';
  const redacted = credential ? message.replaceAll(credential, '[redacted]') : message;
  return redacted.replace(/([?&](?:key|access_token)=)[^&\s]+/giu, '$1[redacted]');
}
