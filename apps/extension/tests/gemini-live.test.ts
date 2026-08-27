import { describe, expect, it, vi } from 'vitest';

import { DEFAULT_OPTIONS } from '../src/contracts';
import { GeminiLiveTranscriber, type GeminiLiveDependencies } from 'hear-my-site/adapter';

class MockWebSocket extends EventTarget {
  readyState = 0;
  readonly sent: string[] = [];
  closeCode: number | null = null;

  send(data: string): void {
    this.sent.push(data);
  }

  close(code = 1000): void {
    this.closeCode = code;
    this.readyState = 3;
    this.dispatchEvent(Object.assign(new Event('close'), { code, reason: '' }));
  }

  open(): void {
    this.readyState = 1;
    this.dispatchEvent(new Event('open'));
  }

  message(value: object): void {
    this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(value) }));
  }
}

describe('GeminiLiveTranscriber', () => {
  it('uses the dedicated transcription setup and streams base64 PCM chunks', async () => {
    vi.stubGlobal('WebSocket', { OPEN: 1, CLOSING: 2 });
    const socket = new MockWebSocket();
    const onInterim = vi.fn();
    const onFinal = vi.fn();
    const onConnectionReady = vi.fn();
    const onFatalError = vi.fn();
    const scheduled = new Map<number, () => void>();
    let timerId = 0;
    const dependencies: GeminiLiveDependencies = {
      createWebSocket: (url) => {
        expect(url).toContain('GenerativeService.BidiGenerateContent');
        expect(url).toContain('key=test-key');
        return socket as unknown as WebSocket;
      },
      setTimeout: (callback, delay) => {
        timerId += 1;
        if (delay < 1_000) queueMicrotask(callback);
        else scheduled.set(timerId, callback);
        return timerId;
      },
      clearTimeout: (id) => scheduled.delete(id as number),
    };
    const client = new GeminiLiveTranscriber({
      credential: { type: 'api-key', value: 'test-key' },
      options: { ...DEFAULT_OPTIONS, languageCode: 'en-US', customVocabulary: ['WebMCP'] },
      callbacks: { onInterim, onFinal, onConnectionReady, onFatalError },
      dependencies,
    });

    const starting = client.start();
    await Promise.resolve();
    socket.open();
    expect(JSON.parse(socket.sent[0] ?? '{}')).toEqual({
      setup: {
        model: 'models/gemini-3.5-transcribe-live',
        generationConfig: { responseModalities: ['TEXT'] },
        inputAudioTranscription: {
          languageCodes: ['en-US'],
          mode: 'VERBATIM',
          customVocabulary: ['WebMCP'],
        },
      },
    });
    socket.message({ setupComplete: {} });
    await starting;
    expect(onConnectionReady).toHaveBeenCalledWith(1);

    client.sendAudio(new Uint8Array([0, 1, 255]).buffer);
    expect(JSON.parse(socket.sent.at(-1) ?? '{}')).toEqual({
      realtimeInput: {
        audio: { data: 'AAH/', mimeType: 'audio/pcm;rate=16000' },
      },
    });

    socket.message({
      serverContent: {
        interimInputTranscription: { text: 'partial' },
        inputTranscription: { text: 'final' },
      },
    });
    expect(onInterim).toHaveBeenCalledWith('partial');
    expect(onFinal).toHaveBeenCalledWith('final', 1);
    expect(onFatalError).not.toHaveBeenCalled();

    await client.stop();
    expect(socket.sent.some((message) => message.includes('audioStreamEnd'))).toBe(true);
    expect(socket.closeCode).toBe(1000);
  });
});
