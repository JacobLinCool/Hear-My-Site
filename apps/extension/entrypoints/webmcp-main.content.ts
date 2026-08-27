/// <reference types="webmcp-types" />

import {
  acquireWebMcpRegistration,
  registerWebMcpTools,
  releaseWebMcpRegistration,
  waitForModelContext,
  type ModelContextLike,
} from 'hear-my-site/adapter';
import type {
  CommandResult,
  SessionSummary,
  StartTranscriptionInput,
  TranscriptQuery,
  TranscriptQueryResult,
} from 'hear-my-site';
import {
  WEBMCP_BRIDGE_SOURCE,
  isWebMcpBridgeResponse,
  type WebMcpBridgeCommand,
  type WebMcpBridgeRequest,
} from '../src/webmcp-bridge';

export default defineContentScript({
  matches: ['https://*/*', 'http://localhost/*', 'http://127.0.0.1/*'],
  runAt: 'document_start',
  world: 'MAIN',
  async main() {
    let modelContext: ModelContextLike;
    try {
      modelContext = await waitForModelContext({ document });
    } catch {
      return;
    }

    const controller = new AbortController();
    const lease = acquireWebMcpRegistration(window, 'extension', controller);
    if (!lease) return;

    try {
      await registerWebMcpTools(
        modelContext,
        {
          start: (input, signal) =>
            callExtension<CommandResult<SessionSummary>>('start', input, signal),
          get: (input, signal) =>
            callExtension<CommandResult<TranscriptQueryResult>>('get', input, signal),
          stop: (signal) =>
            callExtension<CommandResult<SessionSummary>>('stop', {}, signal),
        },
        controller,
      );
    } catch (error) {
      const stillOwnedByExtension = releaseWebMcpRegistration(window, lease);
      if (!stillOwnedByExtension) return;
      throw error;
    }
    window.addEventListener(
      'pagehide',
      () => releaseWebMcpRegistration(window, lease),
      { once: true },
    );
  },
});

function callExtension<T>(
  command: WebMcpBridgeCommand,
  input: StartTranscriptionInput | TranscriptQuery | undefined,
  signal?: AbortSignal,
): Promise<T> {
  if (signal?.aborted) return Promise.reject(new DOMException('The tool call was aborted.', 'AbortError'));
  const id = crypto.randomUUID();
  const request: WebMcpBridgeRequest = {
    source: WEBMCP_BRIDGE_SOURCE,
    direction: 'request',
    id,
    command,
    ...(input && Object.keys(input).length > 0 ? { input } : {}),
  };

  return new Promise((resolve, reject) => {
    const cleanup = (): void => {
      window.clearTimeout(timeout);
      window.removeEventListener('message', onResponse);
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = (): void => {
      cleanup();
      reject(new DOMException('The tool call was aborted.', 'AbortError'));
    };
    const onResponse = (event: MessageEvent<unknown>): void => {
      if (
        event.source !== window ||
        event.origin !== window.location.origin ||
        !isWebMcpBridgeResponse(event.data) ||
        event.data.id !== id
      ) {
        return;
      }
      cleanup();
      if (event.data.error) reject(new Error(event.data.error));
      else resolve(event.data.result as T);
    };
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('Hear My Browser did not respond within 30 seconds.'));
    }, 30_000);

    signal?.addEventListener('abort', onAbort, { once: true });
    window.addEventListener('message', onResponse);
    window.postMessage(request, window.location.origin);
  });
}
