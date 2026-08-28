import type { TranscriptionOptions } from './contracts';
import { HearMySiteError } from './errors';
import type {
  LiveTranscriptionCallbacks,
  MediaStreamTrackLiveTranscriber,
} from './transcriber';

const SETUP_TIMEOUT_MS = 15_000;
export const WEB_SPEECH_RESTART_DELAY_MS = 250;
export const WEB_SPEECH_STOP_TIMEOUT_MS = 1_000;

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  item(index: number): SpeechRecognitionAlternativeLike | null;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  item(index: number): SpeechRecognitionResultLike | null;
}

interface SpeechRecognitionResultEventLike extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string;
}

interface SpeechRecognitionPhraseListLike {
  readonly length: number;
  push(...items: unknown[]): number;
  splice(start: number, deleteCount?: number): unknown[];
}

export interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  unspokenPunctuation?: boolean;
  phrases?: SpeechRecognitionPhraseListLike;
  start(track: MediaStreamTrack): void;
  stop(): void;
  abort(): void;
}

export interface WebSpeechDependencies {
  createRecognition(): SpeechRecognitionLike;
  createPhrase?(phrase: string, boost: number): unknown | null;
  setTimeout(callback: () => void, delay: number): ReturnType<typeof setTimeout>;
  clearTimeout(timer: ReturnType<typeof setTimeout>): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;
type SpeechRecognitionPhraseConstructor = new (phrase: string, boost: number) => unknown;

interface WebSpeechGlobals {
  SpeechRecognition?: SpeechRecognitionConstructor;
  SpeechRecognitionPhrase?: SpeechRecognitionPhraseConstructor;
}

const DEFAULT_DEPENDENCIES: WebSpeechDependencies = {
  createRecognition: () => {
    const Constructor = (globalThis as typeof globalThis & WebSpeechGlobals).SpeechRecognition;
    if (!Constructor) {
      throw new HearMySiteError(
        'WEB_SPEECH_UNAVAILABLE',
        'This browser does not provide the Web Speech recognition API.',
      );
    }
    return new Constructor();
  },
  createPhrase: (phrase, boost) => {
    const Constructor = (globalThis as typeof globalThis & WebSpeechGlobals).SpeechRecognitionPhrase;
    return Constructor ? new Constructor(phrase, boost) : null;
  },
  setTimeout: (callback, delay) => globalThis.setTimeout(callback, delay),
  clearTimeout: (timer) => globalThis.clearTimeout(timer),
};

export class WebSpeechTranscriber implements MediaStreamTrackLiveTranscriber {
  readonly inputKind = 'media-stream-track' as const;
  readonly #options: TranscriptionOptions;
  readonly #callbacks: LiveTranscriptionCallbacks;
  readonly #dependencies: WebSpeechDependencies;
  readonly #finalResultIndexes = new Set<number>();
  readonly #endWaiters = new Set<() => void>();
  #recognition: SpeechRecognitionLike | null = null;
  #track: MediaStreamTrack | null = null;
  #connectionCount = 0;
  #stopping = false;
  #fatalErrorReported = false;
  #useLanguageHint = true;
  #usePhrases = true;
  #restartTimer: ReturnType<typeof setTimeout> | null = null;
  #setupTimer: ReturnType<typeof setTimeout> | null = null;
  #startResolve: (() => void) | null = null;
  #startReject: ((error: HearMySiteError) => void) | null = null;

  constructor(args: {
    options: TranscriptionOptions;
    callbacks: LiveTranscriptionCallbacks;
    dependencies?: WebSpeechDependencies;
  }) {
    this.#options = { ...args.options, customVocabulary: [...args.options.customVocabulary] };
    this.#callbacks = args.callbacks;
    this.#dependencies = args.dependencies ?? DEFAULT_DEPENDENCIES;
  }

  async start(track: MediaStreamTrack): Promise<void> {
    if (this.#recognition || this.#stopping) {
      throw new HearMySiteError('SESSION_ACTIVE', 'The Web Speech client has already started.');
    }
    if (track.kind !== 'audio' || track.readyState !== 'live') {
      throw new HearMySiteError(
        'INVALID_AUDIO_TRACK',
        'Web Speech requires a live audio MediaStreamTrack.',
      );
    }

    const recognition = this.#dependencies.createRecognition();
    this.#recognition = recognition;
    this.#track = track;
    this.#configureRecognition();
    this.#attachListeners(recognition);

    await new Promise<void>((resolve, reject) => {
      this.#startResolve = resolve;
      this.#startReject = reject;
      this.#setupTimer = this.#dependencies.setTimeout(() => {
        this.#reportFatal(
          'WEB_SPEECH_SETUP_TIMEOUT',
          'Web Speech did not begin listening within 15 seconds.',
        );
      }, SETUP_TIMEOUT_MS);
      this.#startRecognition();
    });
  }

  async stop(): Promise<void> {
    if (this.#stopping) return;
    this.#stopping = true;
    this.#clearRestartTimer();
    this.#clearSetupTimer();
    this.#callbacks.onInterim('');
    const recognition = this.#recognition;
    if (!recognition) return;

    let ended = false;
    const endPromise = new Promise<void>((resolve) => {
      const finish = (): void => {
        ended = true;
        this.#endWaiters.delete(finish);
        resolve();
      };
      this.#endWaiters.add(finish);
    });
    try {
      recognition.stop();
    } catch {
      recognition.abort();
      this.#finishEndWaiters();
    }

    let stopTimer: ReturnType<typeof setTimeout> | null = null;
    await Promise.race([
      endPromise,
      new Promise<void>((resolve) => {
        stopTimer = this.#dependencies.setTimeout(resolve, WEB_SPEECH_STOP_TIMEOUT_MS);
      }),
    ]);
    if (stopTimer !== null) this.#dependencies.clearTimeout(stopTimer);
    if (!ended) {
      recognition.abort();
      this.#finishEndWaiters();
    }
    this.#recognition = null;
    this.#track = null;
    this.#finalResultIndexes.clear();
  }

  #configureRecognition(): void {
    const recognition = this.#recognition;
    if (!recognition) return;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.lang = this.#useLanguageHint ? this.#options.languageCode : '';
    if ('unspokenPunctuation' in recognition) {
      recognition.unspokenPunctuation = this.#options.mode === 'SMART';
    }

    const phrases = recognition.phrases;
    if (!phrases) return;
    phrases.splice(0, phrases.length);
    if (!this.#usePhrases || !this.#dependencies.createPhrase) return;
    for (const vocabulary of this.#options.customVocabulary) {
      const phrase = this.#dependencies.createPhrase(vocabulary, 1);
      if (phrase) phrases.push(phrase);
    }
  }

  #attachListeners(recognition: SpeechRecognitionLike): void {
    recognition.addEventListener('start', () => {
      if (recognition !== this.#recognition || this.#stopping) return;
      this.#finalResultIndexes.clear();
      this.#connectionCount += 1;
      this.#callbacks.onConnectionReady(this.#connectionCount);
      this.#resolveStart();
    });
    recognition.addEventListener('result', (event) => {
      if (recognition !== this.#recognition) return;
      this.#handleResult(event as SpeechRecognitionResultEventLike);
    });
    recognition.addEventListener('error', (event) => {
      if (recognition !== this.#recognition || this.#stopping) return;
      this.#handleError(event as SpeechRecognitionErrorEventLike);
    });
    recognition.addEventListener('end', () => {
      if (recognition !== this.#recognition) return;
      this.#callbacks.onInterim('');
      this.#finishEndWaiters();
      if (!this.#stopping && !this.#fatalErrorReported) this.#scheduleRestart();
    });
  }

  #handleResult(event: SpeechRecognitionResultEventLike): void {
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      const result = event.results.item(index);
      const transcript = result?.item(0)?.transcript ?? '';
      if (result?.isFinal && transcript.trim() && !this.#finalResultIndexes.has(index)) {
        this.#finalResultIndexes.add(index);
        this.#callbacks.onFinal(transcript, this.#connectionCount);
      }
    }

    const interim: string[] = [];
    for (let index = 0; index < event.results.length; index += 1) {
      const result = event.results.item(index);
      if (!result || result.isFinal) continue;
      const transcript = result.item(0)?.transcript;
      if (transcript) interim.push(transcript);
    }
    if (!this.#stopping) this.#callbacks.onInterim(interim.join('\n'));
  }

  #handleError(event: SpeechRecognitionErrorEventLike): void {
    switch (event.error) {
      case 'language-not-supported':
        if (this.#useLanguageHint && this.#options.languageCode) {
          this.#useLanguageHint = false;
          this.#configureRecognition();
          this.#scheduleRestart();
          return;
        }
        break;
      case 'phrases-not-supported':
        if (this.#usePhrases) {
          this.#usePhrases = false;
          this.#configureRecognition();
          this.#scheduleRestart();
          return;
        }
        break;
      case 'no-speech':
      case 'aborted':
        return;
    }
    this.#reportFatal(
      'WEB_SPEECH_RECOGNITION_FAILED',
      `Web Speech recognition failed (${event.error || 'unknown'}).`,
    );
  }

  #startRecognition(): void {
    const recognition = this.#recognition;
    const track = this.#track;
    if (!recognition || !track || this.#stopping || this.#fatalErrorReported) return;
    if (track.readyState !== 'live') {
      this.#reportFatal('AUDIO_TRACK_ENDED', 'The mixed audio track ended during transcription.');
      return;
    }
    this.#clearRestartTimer();
    this.#finalResultIndexes.clear();
    try {
      recognition.start(track);
    } catch {
      this.#reportFatal('WEB_SPEECH_START_FAILED', 'Web Speech could not start listening.');
    }
  }

  #scheduleRestart(): void {
    if (this.#restartTimer !== null || this.#stopping || this.#fatalErrorReported) return;
    this.#restartTimer = this.#dependencies.setTimeout(() => {
      this.#restartTimer = null;
      this.#startRecognition();
    }, WEB_SPEECH_RESTART_DELAY_MS);
  }

  #reportFatal(code: string, message: string): void {
    if (this.#fatalErrorReported || this.#stopping) return;
    this.#fatalErrorReported = true;
    this.#clearRestartTimer();
    this.#clearSetupTimer();
    try {
      this.#recognition?.abort();
    } catch {
      // The recognition service is already closed.
    }
    const error = new HearMySiteError(code, message);
    if (this.#startReject) {
      const reject = this.#startReject;
      this.#startResolve = null;
      this.#startReject = null;
      reject(error);
      return;
    }
    this.#callbacks.onFatalError(code, message);
  }

  #resolveStart(): void {
    if (!this.#startResolve) return;
    this.#clearSetupTimer();
    const resolve = this.#startResolve;
    this.#startResolve = null;
    this.#startReject = null;
    resolve();
  }

  #finishEndWaiters(): void {
    const waiters = [...this.#endWaiters];
    this.#endWaiters.clear();
    for (const resolve of waiters) resolve();
  }

  #clearRestartTimer(): void {
    if (this.#restartTimer === null) return;
    this.#dependencies.clearTimeout(this.#restartTimer);
    this.#restartTimer = null;
  }

  #clearSetupTimer(): void {
    if (this.#setupTimer === null) return;
    this.#dependencies.clearTimeout(this.#setupTimer);
    this.#setupTimer = null;
  }
}
