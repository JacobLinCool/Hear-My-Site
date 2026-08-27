import { isRecord, type StartTranscriptionInput, type TranscriptQuery } from './contracts';
export { WEBMCP_TOOL_NAMES } from 'hear-my-site/adapter';

export const WEBMCP_BRIDGE_SOURCE = 'hear-my-browser:webmcp:v1' as const;
export type WebMcpBridgeCommand = 'start' | 'get' | 'stop';

export interface WebMcpBridgeRequest {
  source: typeof WEBMCP_BRIDGE_SOURCE;
  direction: 'request';
  id: string;
  command: WebMcpBridgeCommand;
  input?: StartTranscriptionInput | TranscriptQuery;
}

export interface WebMcpBridgeResponse {
  source: typeof WEBMCP_BRIDGE_SOURCE;
  direction: 'response';
  id: string;
  result?: unknown;
  error?: string;
}

export function isWebMcpBridgeRequest(value: unknown): value is WebMcpBridgeRequest {
  return (
    isRecord(value) &&
    value.source === WEBMCP_BRIDGE_SOURCE &&
    value.direction === 'request' &&
    typeof value.id === 'string' &&
    value.id.length <= 100 &&
    (value.command === 'start' || value.command === 'get' || value.command === 'stop')
  );
}

export function isWebMcpBridgeResponse(value: unknown): value is WebMcpBridgeResponse {
  return (
    isRecord(value) &&
    value.source === WEBMCP_BRIDGE_SOURCE &&
    value.direction === 'response' &&
    typeof value.id === 'string'
  );
}
