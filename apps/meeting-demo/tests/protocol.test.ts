import { describe, expect, it } from 'vitest';
import { normalizeDisplayName, parseClientMessage } from '../src/protocol';

describe('meeting signaling protocol', () => {
  it('normalizes human names without accepting control characters', () => {
    expect(normalizeDisplayName('  Ada   Lovelace ')).toBe('Ada Lovelace');
    expect(normalizeDisplayName('')).toBeNull();
    expect(normalizeDisplayName('Ada\u0000')).toBeNull();
    expect(normalizeDisplayName('a'.repeat(41))).toBeNull();
  });

  it('accepts only targeted offer, answer, and ICE frames', () => {
    expect(parseClientMessage({
      type: 'signal',
      target: 'peer_target_1234',
      kind: 'offer',
      payload: { type: 'offer', sdp: 'v=0' },
    })).toMatchObject({ kind: 'offer' });
    expect(parseClientMessage({
      type: 'signal',
      target: 'peer_target_1234',
      kind: 'offer',
      payload: { type: 'answer', sdp: 'v=0' },
    })).toBeNull();
    expect(parseClientMessage({ type: 'chat', text: 'not supported' })).toBeNull();
  });
});
