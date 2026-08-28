import type { CreateHearMySiteOptions, HearMySite } from 'hear-my-site';
import {
  acquireWebMcpRegistration,
  createSessionWebMcpExecutor,
  registerWebMcpTools,
  releaseWebMcpRegistration,
  TranscriptionSession,
  type AudioSourceOptions,
  type ModelContextLike,
  type SessionAudioMixer,
} from 'hear-my-site/adapter';

class TestAudioMixer implements SessionAudioMixer {
  readonly #sources = new Map<string, { input: MediaStream | MediaStreamTrack; owned: boolean }>();
  #nextId = 1;

  get sourceCount(): number {
    return this.#sources.size;
  }

  addSource(input: MediaStream | MediaStreamTrack, options: AudioSourceOptions = {}): string {
    const id = options.id ?? `e2e-source-${this.#nextId++}`;
    this.#sources.set(id, { input, owned: options.owned ?? false });
    return id;
  }

  removeSource(id: string): boolean {
    return this.#sources.delete(id);
  }

  async startPcm(): Promise<void> {}

  async startMediaStreamTrack(): Promise<MediaStreamTrack> {
    throw new Error('The Gemini-only E2E transport does not use MediaStreamTrack output.');
  }

  async stop(): Promise<void> {
    for (const [id, source] of this.#sources) {
      if (!source.owned) continue;
      stopInput(source.input);
      this.#sources.delete(id);
    }
  }

  async destroy(): Promise<void> {
    for (const source of this.#sources.values()) {
      if (source.owned) stopInput(source.input);
    }
    this.#sources.clear();
  }
}

export async function createE2eHearMySite(
  options: CreateHearMySiteOptions = {},
): Promise<HearMySite> {
  const modelContext = (document as Document & { modelContext?: ModelContextLike }).modelContext;
  if (!modelContext) throw new Error('E2E WebMCP context was not installed.');
  const registration = new AbortController();
  const lease = acquireWebMcpRegistration(globalThis, 'site', registration);
  if (!lease) throw new Error('E2E WebMCP registration lease was not acquired.');
  const session = new TranscriptionSession({
    workletUrl: 'e2e://unused-worklet',
    ...(options.credential ? { credential: options.credential } : {}),
    ...(options.options ? { options: options.options } : {}),
    mixer: new TestAudioMixer(),
    dependencies: {
      randomUUID: () => `e2e-session-${crypto.randomUUID()}`,
      createTranscriber: ({ callbacks }) => ({
        inputKind: 'pcm',
        audioFormat: { sampleRate: 16_000, framesPerChunk: 1_600 },
        async start() {
          callbacks.onConnectionReady(1);
          callbacks.onInterim('Shared session transcript');
          callbacks.onFinal('Shared session transcript from the test transport.', 1);
        },
        sendAudio() {},
        async stop() {},
      }),
    },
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

  return {
    setCredential: (credential) => session.setCredential(credential),
    clearCredential: () => session.clearCredential(),
    addAudioSource: (source, options) => session.addAudioSource(source, options),
    removeAudioSource: (id) => session.removeAudioSource(id),
    subscribe: (listener) => session.subscribe(listener),
    getState: () => session.getState(),
    start: (input) => session.start(input),
    getTranscript: (input) => session.getTranscript(input),
    stop: () => session.stop(),
    async destroy() {
      await session.destroy();
      releaseWebMcpRegistration(globalThis, lease);
    },
  };
}

function stopInput(input: MediaStream | MediaStreamTrack): void {
  if (input instanceof MediaStreamTrack) input.stop();
  else for (const track of input.getTracks()) track.stop();
}
