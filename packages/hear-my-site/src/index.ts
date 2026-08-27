import type {
  AudioSourceOptions,
  CommandResult,
  CredentialInput,
  SessionSummary,
  StartTranscriptionInput,
  StateListener,
  TranscriptQuery,
  TranscriptQueryResult,
  TranscriptState,
  TranscriptionOptions,
} from './contracts';
import { HearMySiteError } from './errors';
import { TranscriptionSession } from './session';
import {
  createSessionWebMcpExecutor,
  registerWebMcpTools,
  waitForModelContext,
  type WebMcpConfiguration,
} from './webmcp';
import {
  acquireWebMcpRegistration,
  releaseWebMcpRegistration,
} from './webmcp-ownership';

export type {
  ApiKeyCredential,
  AudioSourceOptions,
  CommandResult,
  Credential,
  CredentialInput,
  CredentialProvider,
  EphemeralTokenCredential,
  SessionSummary,
  StartTranscriptionInput,
  TranscriptError,
  TranscriptQuery,
  TranscriptQueryResult,
  TranscriptSegment,
  TranscriptState,
  TranscriptWaitQuery,
  TranscriptionMode,
  TranscriptionOptions,
  TranscriptionProvider,
  TranscriptionStatus,
} from './contracts';
export {
  DEFAULT_OPTIONS,
  DEFAULT_TRANSCRIPT_QUERY,
  GEMINI_MODEL,
  OPENAI_MODEL,
} from './contracts';
export { HearMySiteError } from './errors';
export {
  DEFAULT_WEBMCP_TOOLS,
  WEBMCP_TOOL_NAMES,
  type WebMcpConfiguration,
  type WebMcpStartInput,
  type WebMcpToolIdentities,
  type WebMcpToolIdentity,
} from './webmcp';

export interface HearMySite {
  setCredential(credential: CredentialInput): void;
  clearCredential(): void;
  addAudioSource(
    source: MediaStream | MediaStreamTrack,
    options?: AudioSourceOptions,
  ): string;
  removeAudioSource(sourceId: string): boolean;
  subscribe(listener: StateListener): () => void;
  getState(): TranscriptState;
  start(overrides?: StartTranscriptionInput): Promise<CommandResult<SessionSummary>>;
  getTranscript(query?: TranscriptQuery): CommandResult<TranscriptQueryResult>;
  stop(): Promise<CommandResult<SessionSummary>>;
  destroy(): Promise<void>;
}

export interface CreateHearMySiteOptions {
  credential?: CredentialInput;
  options?: Partial<TranscriptionOptions>;
  webMcp?: WebMcpConfiguration;
}

export async function createHearMySite(
  options: CreateHearMySiteOptions = {},
): Promise<HearMySite> {
  const modelContext = await waitForModelContext({ document });
  const registration = new AbortController();
  const lease = acquireWebMcpRegistration(globalThis, 'site', registration);
  if (!lease) {
    throw new HearMySiteError(
      'WEBMCP_REGISTRATION_CONFLICT',
      'Hear My Site could not claim the page WebMCP registration.',
    );
  }
  const session = new TranscriptionSession({
    workletUrl: new URL('./audio-worklet.js?no-inline', import.meta.url).href,
    ...(options.credential ? { credential: options.credential } : {}),
    ...(options.options ? { options: options.options } : {}),
  });
  try {
    await registerWebMcpTools(
      modelContext,
      createSessionWebMcpExecutor(session, {
        allowCredentialInput: options.webMcp?.allowCredentialInput ?? false,
      }),
      registration,
      options.webMcp ?? {},
    );
  } catch (error) {
    releaseWebMcpRegistration(globalThis, lease);
    await session.destroy();
    throw error;
  }

  let destroyPromise: Promise<void> | null = null;
  return {
    setCredential: (credential) => session.setCredential(credential),
    clearCredential: () => session.clearCredential(),
    addAudioSource: (source, sourceOptions) => session.addAudioSource(source, sourceOptions),
    removeAudioSource: (sourceId) => session.removeAudioSource(sourceId),
    subscribe: (listener) => session.subscribe(listener),
    getState: () => session.getState(),
    start: (overrides) => session.start(overrides),
    getTranscript: (query) => session.getTranscript(query),
    stop: () => session.stop(),
    destroy: () => {
      destroyPromise ??= session.destroy().finally(() => {
        releaseWebMcpRegistration(globalThis, lease);
      });
      return destroyPromise;
    },
  };
}
