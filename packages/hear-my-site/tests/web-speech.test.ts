import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_OPTIONS } from '../src/contracts';
import {
  WebSpeechTranscriber,
  WEB_SPEECH_RESTART_DELAY_MS,
  WEB_SPEECH_STOP_TIMEOUT_MS,
  type SpeechRecognitionLike,
  type WebSpeechDependencies,
} from '../src/web-speech';

class FakeSpeechRecognition extends EventTarget implements SpeechRecognitionLike {
  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 0;
  unspokenPunctuation?: boolean;
  phrases?: unknown[];
  readonly startCalls: MediaStreamTrack[] = [];
  stopCount = 0;
  abortCount = 0;

  start(track: MediaStreamTrack): void {
    this.startCalls.push(track);
  }

  stop(): void {
    this.stopCount += 1;
  }

  abort(): void {
    this.abortCount += 1;
  }

  emitStart(): void {
    this.dispatchEvent(new Event('start'));
  }

  emitEnd(): void {
    this.dispatchEvent(new Event('end'));
  }

  emitError(error: string): void {
    this.dispatchEvent(Object.assign(new Event('error'), { error }));
  }

  emitResults(resultIndex: number, results: FakeResult[]): void {
    this.dispatchEvent(Object.assign(new Event('result'), {
      resultIndex,
      results: {
        length: results.length,
        item: (index: number) => results[index] ?? null,
      },
    }));
  }
}

class FakeResult {
  readonly length = 1;

  constructor(
    readonly isFinal: boolean,
    readonly transcript: string,
  ) {}

  item(index: number): { transcript: string } | null {
    return index === 0 ? { transcript: this.transcript } : null;
  }
}

const track = { kind: 'audio', readyState: 'live' } as MediaStreamTrack;

describe('WebSpeechTranscriber', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('starts with a mixed track and emits deduplicated final and replaceable interim text', async () => {
    const recognition = new FakeSpeechRecognition();
    recognition.unspokenPunctuation = false;
    recognition.phrases = [];
    const fixture = createFixture(recognition, {
      createPhrase: (phrase, boost) => ({ phrase, boost }),
    });

    const started = fixture.transcriber.start(track);
    expect(recognition.startCalls).toEqual([track]);
    expect(recognition.continuous).toBe(true);
    expect(recognition.interimResults).toBe(true);
    expect(recognition.maxAlternatives).toBe(1);
    expect(recognition.lang).toBe('en-US');
    expect(recognition.unspokenPunctuation).toBe(true);
    expect(recognition.phrases).toEqual([{ phrase: 'WebMCP', boost: 1 }]);
    recognition.emitStart();
    await started;

    const results = [new FakeResult(true, 'Final one.'), new FakeResult(false, 'working')];
    recognition.emitResults(0, results);
    recognition.emitResults(0, results);
    expect(fixture.callbacks.onFinal).toHaveBeenCalledOnce();
    expect(fixture.callbacks.onFinal).toHaveBeenCalledWith('Final one.', 1);
    expect(fixture.callbacks.onInterim).toHaveBeenLastCalledWith('working');

    recognition.emitResults(1, [results[0]!, new FakeResult(false, 'replacement')]);
    expect(fixture.callbacks.onInterim).toHaveBeenLastCalledWith('replacement');

    const stopped = fixture.transcriber.stop();
    recognition.emitResults(1, [results[0]!, new FakeResult(true, 'Final two.')]);
    recognition.emitEnd();
    await stopped;
    expect(recognition.stopCount).toBe(1);
    expect(fixture.callbacks.onFinal).toHaveBeenLastCalledWith('Final two.', 1);
  });

  it('restarts after an unexpected end and increments the connection count', async () => {
    const recognition = new FakeSpeechRecognition();
    const fixture = createFixture(recognition);
    const started = fixture.transcriber.start(track);
    recognition.emitStart();
    await started;

    recognition.emitEnd();
    await vi.advanceTimersByTimeAsync(WEB_SPEECH_RESTART_DELAY_MS);
    expect(recognition.startCalls).toHaveLength(2);
    recognition.emitStart();
    expect(fixture.callbacks.onConnectionReady).toHaveBeenNthCalledWith(1, 1);
    expect(fixture.callbacks.onConnectionReady).toHaveBeenNthCalledWith(2, 2);

    const stopped = fixture.transcriber.stop();
    recognition.emitEnd();
    await stopped;
  });

  it('ignores unavailable optional enhancements and retries without rejected hints', async () => {
    const recognition = new FakeSpeechRecognition();
    recognition.phrases = [];
    const fixture = createFixture(recognition, {
      createPhrase: (phrase, boost) => ({ phrase, boost }),
    });
    const started = fixture.transcriber.start(track);

    recognition.emitError('phrases-not-supported');
    expect(recognition.phrases).toEqual([]);
    await vi.advanceTimersByTimeAsync(WEB_SPEECH_RESTART_DELAY_MS);
    expect(recognition.startCalls).toHaveLength(2);
    recognition.emitError('language-not-supported');
    expect(recognition.lang).toBe('');
    await vi.advanceTimersByTimeAsync(WEB_SPEECH_RESTART_DELAY_MS);
    expect(recognition.startCalls).toHaveLength(3);
    recognition.emitStart();
    await started;
    expect(fixture.callbacks.onFatalError).not.toHaveBeenCalled();

    const stopped = fixture.transcriber.stop();
    recognition.emitEnd();
    await stopped;

    const minimalRecognition = new FakeSpeechRecognition();
    const minimal = createFixture(minimalRecognition);
    const minimalStarted = minimal.transcriber.start(track);
    minimalRecognition.emitStart();
    await minimalStarted;
    const minimalStopped = minimal.transcriber.stop();
    minimalRecognition.emitEnd();
    await minimalStopped;
  });

  it('reports fatal errors and bounds setup and stop waits', async () => {
    const fatalRecognition = new FakeSpeechRecognition();
    const fatal = createFixture(fatalRecognition);
    const failedStart = fatal.transcriber.start(track);
    fatalRecognition.emitError('network');
    await expect(failedStart).rejects.toMatchObject({ code: 'WEB_SPEECH_RECOGNITION_FAILED' });
    expect(fatalRecognition.abortCount).toBe(1);

    const timeoutRecognition = new FakeSpeechRecognition();
    const timeout = createFixture(timeoutRecognition);
    const timedOutStart = timeout.transcriber.start(track);
    const timedOutExpectation = expect(timedOutStart).rejects.toMatchObject({
      code: 'WEB_SPEECH_SETUP_TIMEOUT',
    });
    await vi.advanceTimersByTimeAsync(15_000);
    await timedOutExpectation;

    const stopRecognition = new FakeSpeechRecognition();
    const stopFixture = createFixture(stopRecognition);
    const started = stopFixture.transcriber.start(track);
    stopRecognition.emitStart();
    await started;
    const stopped = stopFixture.transcriber.stop();
    await vi.advanceTimersByTimeAsync(WEB_SPEECH_STOP_TIMEOUT_MS);
    await stopped;
    expect(stopRecognition.abortCount).toBe(1);
    await vi.runAllTimersAsync();
    expect(stopRecognition.startCalls).toHaveLength(1);
  });
});

function createFixture(
  recognition: FakeSpeechRecognition,
  overrides: Partial<WebSpeechDependencies> = {},
): {
  transcriber: WebSpeechTranscriber;
  callbacks: {
    onInterim: ReturnType<typeof vi.fn>;
    onFinal: ReturnType<typeof vi.fn>;
    onConnectionReady: ReturnType<typeof vi.fn>;
    onFatalError: ReturnType<typeof vi.fn>;
  };
} {
  const callbacks = {
    onInterim: vi.fn(),
    onFinal: vi.fn(),
    onConnectionReady: vi.fn(),
    onFatalError: vi.fn(),
  };
  const dependencies: WebSpeechDependencies = {
    createRecognition: () => recognition,
    setTimeout: (callback, delay) => globalThis.setTimeout(callback, delay),
    clearTimeout: (timer) => globalThis.clearTimeout(timer),
    ...overrides,
  };
  return {
    transcriber: new WebSpeechTranscriber({
      options: {
        ...DEFAULT_OPTIONS,
        provider: 'web-speech',
        languageCode: 'en-US',
        mode: 'SMART',
        customVocabulary: ['WebMCP'],
      },
      callbacks,
      dependencies,
    }),
    callbacks,
  };
}
