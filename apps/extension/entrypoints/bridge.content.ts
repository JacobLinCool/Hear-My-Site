import {
  MESSAGE_CHANNEL,
  type ExtensionCommand,
  type StartTranscriptionInput,
  type TranscriptQuery,
} from '../src/contracts';
import {
  WEBMCP_BRIDGE_SOURCE,
  isWebMcpBridgeRequest,
  type WebMcpBridgeResponse,
} from '../src/webmcp-bridge';

export default defineContentScript({
  matches: ['https://*/*', 'http://localhost/*', 'http://127.0.0.1/*'],
  runAt: 'document_start',
  world: 'ISOLATED',
  main(ctx) {
    ctx.addEventListener(window, 'message', (event: MessageEvent<unknown>) => {
      if (
        event.source !== window ||
        event.origin !== window.location.origin ||
        !isWebMcpBridgeRequest(event.data)
      ) {
        return;
      }

      const request = event.data;
      const command = toExtensionCommand(request.command, request.input);

      void chrome.runtime
        .sendMessage(command)
        .then((result: unknown) => postResponse({
          source: WEBMCP_BRIDGE_SOURCE,
          direction: 'response',
          id: request.id,
          result,
        }))
        .catch((error: unknown) => postResponse({
          source: WEBMCP_BRIDGE_SOURCE,
          direction: 'response',
          id: request.id,
          error: error instanceof Error ? error.message : 'The extension command failed.',
        }));
    });
  },
});

function postResponse(response: WebMcpBridgeResponse): void {
  window.postMessage(response, window.location.origin);
}

function toExtensionCommand(
  command: 'start' | 'get' | 'stop',
  input: unknown,
): ExtensionCommand {
  switch (command) {
    case 'start':
      return {
        channel: MESSAGE_CHANNEL,
        target: 'background',
        command,
        ...(input ? { input: input as StartTranscriptionInput } : {}),
      };
    case 'get':
      return {
        channel: MESSAGE_CHANNEL,
        target: 'background',
        command,
        ...(input ? { input: input as TranscriptQuery } : {}),
      };
    case 'stop':
      return { channel: MESSAGE_CHANNEL, target: 'background', command };
  }
}
