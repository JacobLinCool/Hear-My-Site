import { describe, expect, it } from 'vitest';

import { WEBMCP_TOOL_NAMES } from '../src/webmcp-bridge';

describe('WebMCP contract', () => {
  it('exposes exactly the three focused tools', () => {
    expect(Object.values(WEBMCP_TOOL_NAMES)).toEqual([
      'start_browser_transcription',
      'get_browser_transcript',
      'stop_browser_transcription',
    ]);
    expect(new Set(Object.values(WEBMCP_TOOL_NAMES)).size).toBe(3);
    expect(Object.values(WEBMCP_TOOL_NAMES).every((name) => name.length <= 30)).toBe(true);
  });
});
