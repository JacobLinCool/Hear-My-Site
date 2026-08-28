import {
  MESSAGE_CHANNEL,
  createInitialState,
  type CommandResult,
  type ExtensionCommand,
  type PublicStateUpdateMessage,
  type StoredSettings,
  type TranscriptState,
  type TranscriptionProvider,
  type TranscriptionStatus,
} from '../../src/contracts';
import {
  SETTINGS_STORAGE_KEY,
  STATE_STORAGE_KEY,
  parseStoredSettings,
  resolveTranscriptionOptions,
  validateCredential,
} from '../../src/settings';

const MAX_RENDERED_SEGMENTS = 120;

const elements = {
  settingsToggle: requiredElement<HTMLButtonElement>('settings-toggle'),
  settingsPanel: requiredElement<HTMLElement>('settings-panel'),
  settingsForm: requiredElement<HTMLFormElement>('settings-form'),
  settingsSave: requiredElement<HTMLButtonElement>('settings-save'),
  provider: requiredElement<HTMLSelectElement>('provider'),
  providerTitle: requiredElement<HTMLElement>('provider-title'),
  modelPill: requiredElement<HTMLElement>('model-pill'),
  credentialFields: requiredElement<HTMLElement>('credential-fields'),
  credentialLabel: requiredElement<HTMLElement>('credential-label'),
  credentialHelp: requiredElement<HTMLElement>('credential-help'),
  apiKey: requiredElement<HTMLInputElement>('api-key'),
  revealKey: requiredElement<HTMLButtonElement>('reveal-key'),
  clearKey: requiredElement<HTMLButtonElement>('clear-key'),
  languageCode: requiredElement<HTMLInputElement>('language-code'),
  mode: requiredElement<HTMLSelectElement>('mode'),
  vocabulary: requiredElement<HTMLTextAreaElement>('vocabulary'),
  liveState: requiredElement<HTMLElement>('live-state'),
  statusLabel: requiredElement<HTMLElement>('status-label'),
  sessionTime: requiredElement<HTMLElement>('session-time'),
  tabTitle: requiredElement<HTMLElement>('tab-title'),
  visualizer: requiredElement<HTMLElement>('level-visualizer'),
  startButton: requiredElement<HTMLButtonElement>('start-button'),
  stopButton: requiredElement<HTMLButtonElement>('stop-button'),
  errorMessage: requiredElement<HTMLElement>('error-message'),
  transcript: requiredElement<HTMLElement>('transcript'),
  emptyState: requiredElement<HTMLElement>('empty-state'),
  segments: requiredElement<HTMLElement>('segments'),
  interim: requiredElement<HTMLElement>('interim'),
  transcriptAnnouncer: requiredElement<HTMLElement>('transcript-announcer'),
  copyButton: requiredElement<HTMLButtonElement>('copy-button'),
  toast: requiredElement<HTMLElement>('toast'),
  privacyNoteCopy: requiredElement<HTMLElement>('privacy-note-copy'),
};

let state: TranscriptState = createInitialState();
let settings: StoredSettings = parseStoredSettings(undefined);
let activeTabId: number | null = null;
let activeTabTitle = '';
let toastTimer: number | null = null;
let settingsSaving = false;
let announcedSessionId: string | null = null;
let lastAnnouncedSegmentId = 0;

elements.settingsToggle.addEventListener('click', () => toggleSettings());
elements.provider.addEventListener('change', () => {
  elements.apiKey.value = '';
  renderProviderSettings();
});
elements.revealKey.addEventListener('click', toggleKeyVisibility);
elements.clearKey.addEventListener('click', () => void forgetApiKey());
elements.settingsForm.addEventListener('submit', handleSettingsSubmit);
elements.startButton.addEventListener('click', handleStartClick);
elements.stopButton.addEventListener('click', () => void stopTranscription());
elements.copyButton.addEventListener('click', () => void copyTranscript());

chrome.runtime.onMessage.addListener((message: unknown) => {
  if (!isPublicStateUpdate(message)) return undefined;
  state = message.state;
  render();
  return undefined;
});

chrome.tabs.onActivated.addListener(() => void refreshActiveTab());
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (tabId === activeTabId && changeInfo.title) {
    activeTabTitle = changeInfo.title;
    render();
  }
});

window.setInterval(renderDuration, 1_000);
void initialize();

async function initialize(): Promise<void> {
  const [storedSettings, storedState] = await Promise.all([
    chrome.storage.local.get(SETTINGS_STORAGE_KEY),
    chrome.storage.session.get(STATE_STORAGE_KEY),
  ]);
  settings = parseStoredSettings(storedSettings[SETTINGS_STORAGE_KEY]);
  if (isTranscriptState(storedState[STATE_STORAGE_KEY])) {
    state = storedState[STATE_STORAGE_KEY];
  }
  await refreshActiveTab();
  populateSettingsForm();
  if (settings.provider !== 'web-speech' && !settings.apiKey) toggleSettings(true);
  render();
}

async function refreshActiveTab(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTabId = tab?.id ?? null;
  activeTabTitle = tab?.title ?? '';
  render();
}

function handleStartClick(): void {
  if (settings.provider !== 'web-speech' && !settings.apiKey) {
    toggleSettings(true);
    showToast(`Add a ${providerName(settings.provider)} API key first.`);
    elements.apiKey.focus();
    return;
  }
  if (activeTabId === null) {
    showToast('No active browser tab is available.');
    return;
  }

  const streamIdPromise = chrome.tabCapture.getMediaStreamId({ targetTabId: activeTabId });
  void startWithCapture(streamIdPromise);
}

function handleSettingsSubmit(event: SubmitEvent): void {
  event.preventDefault();
  if (settingsSaving) return;
  if (activeTabId === null) {
    showToast('No active browser tab is available.');
    return;
  }

  // Request the stream synchronously from the submit gesture. Saving settings
  // is asynchronous and must not consume Chrome's capture activation first.
  const streamIdPromise = chrome.tabCapture.getMediaStreamId({ targetTabId: activeTabId });
  void saveSettingsAndStart(streamIdPromise);
}

async function saveSettingsAndStart(streamIdPromise: Promise<string>): Promise<void> {
  settingsSaving = true;
  render();
  try {
    const provider = selectedProvider();
    const apiKey =
      provider === 'web-speech'
        ? ''
        : validateCredential(
            provider,
            elements.apiKey.value || (provider === settings.provider ? settings.apiKey : ''),
          ).value;
    const customVocabulary = elements.vocabulary.value
      .split(/[,\n]/u)
      .map((item) => item.trim())
      .filter(Boolean);
    const options = resolveTranscriptionOptions(
      { ...settings, apiKey },
      {
        provider,
        languageCode: elements.languageCode.value,
        mode: elements.mode.value === 'VERBATIM' ? 'VERBATIM' : 'SMART',
        customVocabulary,
      },
    );
    settings = { apiKey, ...options };
    await chrome.storage.local.set({ [SETTINGS_STORAGE_KEY]: settings });
    elements.apiKey.value = '';
    populateSettingsForm();
    toggleSettings(false);
    showToast('Settings saved locally.');
    await startWithCapture(streamIdPromise);
  } catch (error) {
    // Consume the already-issued stream ID promise so it cannot become an
    // unhandled rejection when validation fails.
    void streamIdPromise.catch(() => undefined);
    showToast(error instanceof Error ? error.message : 'Could not save settings.');
  } finally {
    settingsSaving = false;
    render();
  }
}

async function startWithCapture(streamIdPromise: Promise<string>): Promise<void> {
  if (activeTabId === null) return;
  setBusy('starting');
  try {
    const streamId = await streamIdPromise;
    const command: ExtensionCommand = {
      channel: MESSAGE_CHANNEL,
      target: 'background',
      command: 'start',
      tabId: activeTabId,
      streamId,
    };
    const result = (await chrome.runtime.sendMessage(command)) as CommandResult;
    showToast(result.message);
    await refreshStateFromStorage();
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'The browser could not capture this tab.');
    await refreshStateFromStorage();
  }
}

async function stopTranscription(): Promise<void> {
  setBusy('stopping');
  const command: ExtensionCommand = {
    channel: MESSAGE_CHANNEL,
    target: 'background',
    command: 'stop',
  };
  try {
    const result = (await chrome.runtime.sendMessage(command)) as CommandResult;
    showToast(result.message);
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Could not stop transcription.');
  }
  await refreshStateFromStorage();
}

async function forgetApiKey(): Promise<void> {
  if (state.status === 'starting' || state.status === 'transcribing') {
    await stopTranscription();
  }
  settings = { ...settings, apiKey: '' };
  await chrome.storage.local.set({ [SETTINGS_STORAGE_KEY]: settings });
  elements.apiKey.value = '';
  populateSettingsForm();
  toggleSettings(true);
  showToast(`${providerName(settings.provider)} API key removed from this browser profile.`);
}

async function refreshStateFromStorage(): Promise<void> {
  const stored = await chrome.storage.session.get(STATE_STORAGE_KEY);
  if (isTranscriptState(stored[STATE_STORAGE_KEY])) state = stored[STATE_STORAGE_KEY];
  render();
}

function render(): void {
  const active = state.status === 'starting' || state.status === 'transcribing';
  const busy = state.status === 'starting' || state.status === 'stopping';
  elements.liveState.dataset.status = state.status;
  elements.statusLabel.textContent = statusLabel(state.status);
  elements.visualizer.classList.toggle('is-live', state.status === 'transcribing');
  elements.startButton.disabled = active || busy || activeTabId === null;
  elements.stopButton.disabled = !active || busy;
  elements.settingsSave.disabled = settingsSaving || active || busy || activeTabId === null;
  elements.tabTitle.textContent =
    active && state.tabTitle
      ? state.tabTitle
      : activeTabTitle || 'Open a video, lesson, or meeting, then start listening.';

  const error = state.error;
  elements.errorMessage.hidden = !error;
  elements.errorMessage.textContent = error?.message ?? '';
  renderDuration();
  renderTranscript();
}

function renderTranscript(): void {
  const wasNearBottom =
    elements.transcript.scrollHeight - elements.transcript.scrollTop - elements.transcript.clientHeight <
    70;
  const visibleSegments = state.segments.slice(-MAX_RENDERED_SEGMENTS);
  const fragment = document.createDocumentFragment();

  for (const segment of visibleSegments) {
    const row = document.createElement('article');
    row.className = 'segment';
    const id = document.createElement('span');
    id.className = 'segment-id';
    id.textContent = String(segment.id).padStart(2, '0');
    const text = document.createElement('p');
    text.className = 'segment-text';
    text.dir = 'auto';
    text.textContent = segment.text;
    row.append(id, text);
    fragment.append(row);
  }

  elements.segments.replaceChildren(fragment);
  elements.emptyState.hidden = visibleSegments.length > 0 || Boolean(state.interim);
  elements.interim.hidden = !state.interim;
  elements.interim.textContent = state.interim;
  elements.copyButton.disabled = state.segments.length === 0 && !state.interim;
  announceLatestFinalSegment();
  if (wasNearBottom) elements.transcript.scrollTop = elements.transcript.scrollHeight;
}

function announceLatestFinalSegment(): void {
  if (announcedSessionId !== state.sessionId) {
    announcedSessionId = state.sessionId;
    lastAnnouncedSegmentId = 0;
  }
  const latest = state.segments.at(-1);
  if (!latest || latest.id <= lastAnnouncedSegmentId) return;
  lastAnnouncedSegmentId = latest.id;
  elements.transcriptAnnouncer.textContent = `Transcript update: ${latest.text}`;
}

function renderDuration(): void {
  if (!state.startedAt) {
    elements.sessionTime.textContent = '00:00';
    return;
  }
  const end = state.stoppedAt ? new Date(state.stoppedAt).getTime() : Date.now();
  const elapsedSeconds = Math.max(0, Math.floor((end - new Date(state.startedAt).getTime()) / 1_000));
  const hours = Math.floor(elapsedSeconds / 3_600);
  const minutes = Math.floor((elapsedSeconds % 3_600) / 60);
  const seconds = elapsedSeconds % 60;
  elements.sessionTime.textContent =
    hours > 0
      ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
      : `${pad(minutes)}:${pad(seconds)}`;
}

async function copyTranscript(): Promise<void> {
  const text = [...state.segments.map((segment) => segment.text), state.interim]
    .filter(Boolean)
    .join('\n');
  if (!text) return;
  await navigator.clipboard.writeText(text);
  showToast('Transcript copied.');
}

function populateSettingsForm(): void {
  elements.provider.value = settings.provider;
  elements.apiKey.placeholder = settings.apiKey
    ? 'A key is saved in this browser profile'
    : `Paste your ${providerName(settings.provider)} API key`;
  elements.languageCode.value = settings.languageCode;
  elements.mode.value = settings.mode;
  elements.vocabulary.value = settings.customVocabulary.join(', ');
  elements.clearKey.disabled = !settings.apiKey;
  renderProviderSettings();
}

function renderProviderSettings(): void {
  const provider = selectedProvider();
  const isGemini = provider === 'gemini';
  const isWebSpeech = provider === 'web-speech';
  elements.providerTitle.textContent = isWebSpeech
    ? 'Chrome Web Speech'
    : isGemini
      ? 'Gemini Live'
      : 'OpenAI Realtime';
  elements.modelPill.textContent = isWebSpeech
    ? 'Browser managed'
    : isGemini
      ? '3.5 Transcribe Live'
      : 'GPT-Live-Transcribe';
  elements.credentialFields.hidden = isWebSpeech;
  elements.apiKey.disabled = isWebSpeech;
  elements.revealKey.disabled = isWebSpeech;
  elements.clearKey.hidden = isWebSpeech;
  elements.credentialLabel.textContent = `${providerName(provider)} API key`;
  elements.credentialHelp.textContent =
    'Stored only in this browser profile. It is never bundled with the extension.';
  elements.apiKey.placeholder =
    provider === settings.provider && settings.apiKey
      ? 'A key is saved in this browser profile'
      : `Paste your ${providerName(provider)} API key`;
  elements.clearKey.disabled = isWebSpeech || provider !== settings.provider || !settings.apiKey;
  elements.privacyNoteCopy.textContent = isWebSpeech
    ? 'Audio is handled by Chrome speech recognition and may be processed locally or remotely. Stop releases capture immediately.'
    : `Audio streams directly from this extension to ${providerName(provider)}. Stop releases capture immediately.`;
}

function selectedProvider(): TranscriptionProvider {
  if (elements.provider.value === 'openai' || elements.provider.value === 'web-speech') {
    return elements.provider.value;
  }
  return 'gemini';
}

function providerName(provider: TranscriptionProvider): string {
  if (provider === 'gemini') return 'Gemini';
  return provider === 'openai' ? 'OpenAI' : 'Chrome Web Speech';
}

function toggleSettings(force?: boolean): void {
  const shouldOpen = force ?? elements.settingsPanel.hidden;
  elements.settingsPanel.hidden = !shouldOpen;
  elements.settingsToggle.setAttribute('aria-expanded', String(shouldOpen));
  elements.settingsToggle.setAttribute('aria-label', shouldOpen ? 'Close settings' : 'Open settings');
}

function toggleKeyVisibility(): void {
  const visible = elements.apiKey.type === 'text';
  elements.apiKey.type = visible ? 'password' : 'text';
  elements.revealKey.textContent = visible ? 'Show' : 'Hide';
}

function setBusy(status: 'starting' | 'stopping'): void {
  state = { ...state, status };
  render();
}

function showToast(message: string): void {
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.hidden = false;
  toastTimer = window.setTimeout(() => {
    elements.toast.hidden = true;
    toastTimer = null;
  }, 3_200);
}

function statusLabel(status: TranscriptionStatus): string {
  switch (status) {
    case 'starting':
      return 'Connecting';
    case 'transcribing':
      return 'Listening live';
    case 'stopping':
      return 'Stopping';
    case 'stopped':
      return 'Stopped';
    case 'error':
      return 'Needs attention';
    case 'idle':
      return 'Ready';
  }
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function requiredElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing required element: ${id}`);
  return element as T;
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

function isPublicStateUpdate(value: unknown): value is PublicStateUpdateMessage {
  return (
    typeof value === 'object' &&
    value !== null &&
    'channel' in value &&
    (value as { channel: unknown }).channel === MESSAGE_CHANNEL &&
    'target' in value &&
    (value as { target: unknown }).target === 'clients' &&
    'event' in value &&
    (value as { event: unknown }).event === 'state-update' &&
    'state' in value &&
    isTranscriptState((value as { state: unknown }).state)
  );
}
