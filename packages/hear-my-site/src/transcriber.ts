import type { PcmAudioFormat } from './audio-mixer';
import type {
  CredentialInput,
  TranscriptionOptions,
  TranscriptionProvider,
} from './contracts';
import { GeminiLiveTranscriber } from './gemini-live';
import { OpenAiLiveTranscriber } from './openai-live';

export interface LiveTranscriptionCallbacks {
  onInterim(text: string): void;
  onFinal(text: string, connection: number): void;
  onConnectionReady(connection: number): void;
  onFatalError(code: string, message: string): void;
}

export interface LiveTranscriber {
  readonly audioFormat: PcmAudioFormat;
  start(): Promise<void>;
  sendAudio(chunk: ArrayBuffer): void;
  stop(): Promise<void>;
}

export interface LiveTranscriberArguments {
  provider: TranscriptionProvider;
  credential: CredentialInput;
  options: TranscriptionOptions;
  callbacks: LiveTranscriptionCallbacks;
}

export function createLiveTranscriber(args: LiveTranscriberArguments): LiveTranscriber {
  switch (args.provider) {
    case 'gemini':
      return new GeminiLiveTranscriber(args);
    case 'openai':
      return new OpenAiLiveTranscriber(args);
  }
}
