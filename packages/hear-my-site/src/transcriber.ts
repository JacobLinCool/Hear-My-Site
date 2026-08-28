import type { PcmAudioFormat } from './audio-mixer';
import type {
  CredentialInput,
  TranscriptionOptions,
  TranscriptionProvider,
} from './contracts';
import { GeminiLiveTranscriber } from './gemini-live';
import { OpenAiLiveTranscriber } from './openai-live';
import { WebSpeechTranscriber } from './web-speech';
import { HearMySiteError } from './errors';

export interface LiveTranscriptionCallbacks {
  onInterim(text: string): void;
  onFinal(text: string, connection: number): void;
  onConnectionReady(connection: number): void;
  onFatalError(code: string, message: string): void;
}

export interface PcmLiveTranscriber {
  readonly inputKind: 'pcm';
  readonly audioFormat: PcmAudioFormat;
  start(): Promise<void>;
  sendAudio(chunk: ArrayBuffer): void;
  stop(): Promise<void>;
}

export interface MediaStreamTrackLiveTranscriber {
  readonly inputKind: 'media-stream-track';
  start(track: MediaStreamTrack): Promise<void>;
  stop(): Promise<void>;
}

export type LiveTranscriber = PcmLiveTranscriber | MediaStreamTrackLiveTranscriber;

export interface LiveTranscriberArguments {
  provider: TranscriptionProvider;
  credential: CredentialInput | null;
  options: TranscriptionOptions;
  callbacks: LiveTranscriptionCallbacks;
}

export function createLiveTranscriber(args: LiveTranscriberArguments): LiveTranscriber {
  switch (args.provider) {
    case 'gemini':
      if (!args.credential) {
        throw new HearMySiteError('MISSING_CREDENTIAL', 'Gemini transcription requires a credential.');
      }
      return new GeminiLiveTranscriber({
        credential: args.credential,
        options: args.options,
        callbacks: args.callbacks,
      });
    case 'openai':
      if (!args.credential) {
        throw new HearMySiteError('MISSING_CREDENTIAL', 'OpenAI transcription requires a credential.');
      }
      return new OpenAiLiveTranscriber({
        credential: args.credential,
        options: args.options,
        callbacks: args.callbacks,
      });
    case 'web-speech':
      return new WebSpeechTranscriber(args);
  }
}
