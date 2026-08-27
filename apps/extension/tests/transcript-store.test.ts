import { describe, expect, it } from 'vitest';

import { DEFAULT_OPTIONS } from '../src/contracts';
import { TranscriptStore, queryTranscriptState } from 'hear-my-site/adapter';

describe('TranscriptStore', () => {
  it('returns finalized transcript incrementally with a stable cursor', () => {
    const store = new TranscriptStore(() => new Date('2026-08-27T00:00:00.000Z'));
    store.begin({
      sessionId: 'session-1',
      audioSourceCount: 1,
      options: { ...DEFAULT_OPTIONS, customVocabulary: [] },
    });
    store.markTranscribing(1);
    store.appendFinal('The first idea.', 1);
    store.appendFinal('The second idea.', 1);
    store.setInterim('And a partial thought');

    const first = store.query({ afterSegmentId: 0, maxChars: 256 });
    expect(first.segments.map((segment) => segment.text)).toEqual([
      'The first idea.',
      'The second idea.',
    ]);
    expect(first.cursor).toBe(2);
    expect(first.interim).toBe('And a partial thought');
    expect(first.hasMore).toBe(false);

    store.appendFinal('The third idea.', 1);
    const next = store.query({ afterSegmentId: first.cursor, includeInterim: false });
    expect(next.segments.map((segment) => segment.text)).toEqual(['The third idea.']);
    expect(next.cursor).toBe(3);
    expect(next.interim).toBe('');
  });

  it('normalizes whitespace and splits very long utterances into queryable segments', () => {
    const store = new TranscriptStore();
    store.begin({
      sessionId: 'session-2',
      audioSourceCount: 1,
      options: { ...DEFAULT_OPTIONS, customVocabulary: [] },
    });

    const appended = store.appendFinal(`  ${'word '.repeat(450)}  `, 2);
    expect(appended.length).toBeGreaterThan(1);
    expect(appended.every((segment) => segment.text.length <= 256)).toBe(true);
    expect(appended[0]?.text.startsWith('word')).toBe(true);
    expect(store.snapshot().interim).toBe('');
  });

  it('never returns more finalized text than maxChars', () => {
    const store = new TranscriptStore();
    store.begin({
      sessionId: 'session-3',
      audioSourceCount: 1,
      options: { ...DEFAULT_OPTIONS, customVocabulary: [] },
    });
    store.appendFinal('word '.repeat(400), 1);

    const result = store.query({ afterSegmentId: 0, maxChars: 256 });
    const returnedCharacters = result.segments.reduce(
      (total, segment) => total + segment.text.length,
      0,
    );

    expect(returnedCharacters).toBeLessThanOrEqual(256);
    expect(result.segments.length).toBeGreaterThan(0);
    expect(result.hasMore).toBe(true);
  });

  it('returns up to 50,000 finalized characters by default', () => {
    const store = new TranscriptStore();
    store.begin({
      sessionId: 'session-4',
      audioSourceCount: 1,
      options: { ...DEFAULT_OPTIONS, customVocabulary: [] },
    });
    store.appendFinal('word '.repeat(12_000), 1);

    const result = store.query();
    const returnedCharacters = result.segments.reduce(
      (total, segment) => total + segment.text.length,
      0,
    );

    expect(returnedCharacters).toBeGreaterThan(20_000);
    expect(returnedCharacters).toBeLessThanOrEqual(50_000);
    expect(result.hasMore).toBe(true);
  });

  it('reports when the requested cursor predates retained history', () => {
    const state = {
      ...new TranscriptStore().snapshot(),
      droppedSegments: 4,
      nextSegmentId: 7,
      segments: [
        { id: 5, text: 'retained one', receivedAt: '2026-08-27T00:00:00.000Z', connection: 1 },
        { id: 6, text: 'retained two', receivedAt: '2026-08-27T00:00:01.000Z', connection: 1 },
      ],
    };

    expect(queryTranscriptState(state, { afterSegmentId: 0 }).historyTruncated).toBe(true);
    expect(queryTranscriptState(state, { afterSegmentId: 4 }).historyTruncated).toBe(false);
  });
});
