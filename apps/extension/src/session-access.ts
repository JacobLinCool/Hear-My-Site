import type { TranscriptState } from './contracts';

export function canAccessSession(
  state: Pick<TranscriptState, 'tabId'>,
  requestingTabId: number | undefined,
): boolean {
  return requestingTabId === undefined || state.tabId === null || state.tabId === requestingTabId;
}
