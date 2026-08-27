import { describe, expect, it } from 'vitest';

import { canAccessSession } from '../src/session-access';

describe('session access policy', () => {
  it('limits page-originated commands to the session owner tab', () => {
    expect(canAccessSession({ tabId: 42 }, 42)).toBe(true);
    expect(canAccessSession({ tabId: 42 }, 7)).toBe(false);
  });

  it('allows extension pages and an idle unowned state', () => {
    expect(canAccessSession({ tabId: 42 }, undefined)).toBe(true);
    expect(canAccessSession({ tabId: null }, 7)).toBe(true);
  });
});
