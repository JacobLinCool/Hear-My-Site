import {
  failure,
  type CommandResult,
  type Credential,
  type SessionSummary,
  type StartTranscriptionInput,
  type TranscriptQuery,
  type TranscriptQueryResult,
  type TranscriptWaitQuery,
} from './contracts';
import { HearMySiteError } from './errors';
import type { TranscriptionSession } from './session';

export interface WebMcpToolIdentity {
  name: string;
  title: string;
  description: string;
}

export interface WebMcpToolIdentities {
  start: WebMcpToolIdentity;
  get: WebMcpToolIdentity;
  stop: WebMcpToolIdentity;
}

export interface WebMcpConfiguration {
  tools?: WebMcpToolIdentities;
  allowCredentialInput?: boolean;
  transcriptWaitMs?: number;
}

export interface WebMcpStartInput extends StartTranscriptionInput {
  credential?: Credential;
}

export const DEFAULT_WEBMCP_TOOLS: Readonly<WebMcpToolIdentities> = Object.freeze({
  start: Object.freeze({
    name: 'start_browser_transcription',
    title: 'Start browser transcription',
    description:
      'Start live transcription from the audio sources supplied by this page. A user gesture is required; Gemini and OpenAI also require a configured provider credential.',
  }),
  get: Object.freeze({
    name: 'get_browser_transcript',
    title: 'Get browser transcript',
    description:
      'Read new finalized transcript segments and current interim text. Pass the returned cursor as afterSegmentId on the next call.',
  }),
  stop: Object.freeze({
    name: 'stop_browser_transcription',
    title: 'Stop browser transcription',
    description:
      'Stop live transcription and release package-owned audio and provider resources. Retained transcript remains readable.',
  }),
});

export const WEBMCP_TOOL_NAMES = Object.freeze({
  start: DEFAULT_WEBMCP_TOOLS.start.name,
  get: DEFAULT_WEBMCP_TOOLS.get.name,
  stop: DEFAULT_WEBMCP_TOOLS.stop.name,
} as const);

export interface WebMcpExecutor {
  start(
    input?: WebMcpStartInput,
    signal?: AbortSignal,
  ): Promise<CommandResult<SessionSummary>>;
  get(
    input?: TranscriptWaitQuery,
    signal?: AbortSignal,
  ): CommandResult<TranscriptQueryResult> | Promise<CommandResult<TranscriptQueryResult>>;
  stop(signal?: AbortSignal): Promise<CommandResult<SessionSummary>>;
}

export interface WebMcpToolContext {
  signal?: AbortSignal;
}

export interface WebMcpToolDefinition {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: Record<string, boolean>;
  execute(input: unknown, context?: WebMcpToolContext): unknown | Promise<unknown>;
}

export interface ModelContextLike {
  registerTool(tool: WebMcpToolDefinition, options: { signal: AbortSignal }): Promise<void> | void;
}

interface ResolvedWebMcpConfiguration {
  tools: WebMcpToolIdentities;
  allowCredentialInput: boolean;
  transcriptWaitMs: number | null;
}

export function createWebMcpTools(
  executor: WebMcpExecutor,
  configuration: WebMcpConfiguration = {},
): readonly WebMcpToolDefinition[] {
  const resolved = resolveWebMcpConfiguration(configuration);
  const startProperties: Record<string, unknown> = {
    provider: {
      type: 'string',
      enum: ['gemini', 'openai', 'web-speech'],
      description: 'Live transcription service. Defaults to the provider configured by the page.',
    },
    languageCode: {
      type: 'string',
      description: 'Optional BCP-47 language hint. Omit for automatic multilingual detection.',
    },
    mode: {
      type: 'string',
      enum: ['SMART', 'VERBATIM'],
      description: 'SMART improves readability; VERBATIM preserves fillers and false starts.',
    },
    customVocabulary: {
      type: 'array',
      maxItems: 100,
      items: { type: 'string', maxLength: 100 },
      description: 'Optional names or technical terms to bias recognition.',
    },
  };
  if (resolved.allowCredentialInput) {
    startProperties['credential'] = {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['api-key', 'ephemeral-token'] },
        value: { type: 'string', minLength: 1, maxLength: 16_384 },
      },
      required: ['type', 'value'],
      additionalProperties: false,
      description:
        'Provider credential supplied by the calling agent. It remains in this page session and is never returned by a tool.',
    };
  }

  const getProperties: Record<string, unknown> = {
    afterSegmentId: {
      type: 'integer',
      minimum: 0,
      description: 'Return finalized segments after this cursor. Use 0 for the earliest retained text.',
    },
    maxChars: {
      type: 'integer',
      minimum: 256,
      maximum: 50_000,
      default: 50_000,
      description: 'Maximum finalized transcript characters to return.',
    },
    includeInterim: {
      type: 'boolean',
      default: true,
      description: 'Include the latest speculative partial transcript.',
    },
  };
  if (resolved.transcriptWaitMs !== null) {
    getProperties['waitMs'] = {
      type: 'integer',
      minimum: 0,
      maximum: 30_000,
      default: resolved.transcriptWaitMs,
      description:
        'Wait up to this many milliseconds for a finalized segment or session-state change when the cursor is already current.',
    };
  }

  return [
    {
      ...resolved.tools.start,
      inputSchema: {
        type: 'object',
        properties: startProperties,
        additionalProperties: false,
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
        untrustedContentHint: false,
      },
      execute: (input, context) =>
        executor.start(isObject(input) ? (input as WebMcpStartInput) : undefined, context?.signal),
    },
    {
      ...resolved.tools.get,
      inputSchema: {
        type: 'object',
        properties: getProperties,
        additionalProperties: false,
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        untrustedContentHint: true,
      },
      execute: (input, context) => {
        const parsed = isObject(input) ? (input as TranscriptWaitQuery) : undefined;
        const query = resolved.transcriptWaitMs === null
          ? parsed
          : { ...parsed, waitMs: parsed?.waitMs ?? resolved.transcriptWaitMs };
        return executor.get(query, context?.signal);
      },
    },
    {
      ...resolved.tools.stop,
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
        untrustedContentHint: false,
      },
      execute: (_input, context) => executor.stop(context?.signal),
    },
  ] as const;
}

export function createSessionWebMcpExecutor(
  session: TranscriptionSession,
  options: { allowCredentialInput?: boolean } = {},
): WebMcpExecutor {
  return {
    start: async (input, signal) => {
      const { credential, ...overrides } = input ?? {};
      if (credential !== undefined) {
        if (!options.allowCredentialInput) {
          return failure(
            'CREDENTIAL_INPUT_DISABLED',
            'This site does not accept provider credentials through its WebMCP start tool.',
          );
        }
        if (!isCredential(credential)) {
          return failure('INVALID_CREDENTIAL_INPUT', 'credential must contain a supported type and non-empty value.');
        }
        session.setCredential({ ...credential });
      }
      return await session.start(overrides, signal);
    },
    get: (input, signal) => session.waitForTranscript(input, signal),
    stop: (signal) => session.stop(signal),
  };
}

export async function registerWebMcpTools(
  modelContext: ModelContextLike,
  executor: WebMcpExecutor,
  controller: AbortController,
  configuration: WebMcpConfiguration = {},
): Promise<void> {
  const tools = createWebMcpTools(executor, configuration);
  try {
    await Promise.all(
      tools.map((tool) => modelContext.registerTool(tool, { signal: controller.signal })),
    );
  } catch (error) {
    controller.abort();
    throw new HearMySiteError(
      'WEBMCP_REGISTRATION_FAILED',
      `WebMCP tool registration failed: ${registrationErrorMessage(error)}`,
      { cause: error },
    );
  }
}

export async function waitForModelContext(args: {
  document: Document;
  timeoutMs?: number;
  pollMs?: number;
}): Promise<ModelContextLike> {
  const timeoutMs = args.timeoutMs ?? 5_000;
  const pollMs = args.pollMs ?? 50;
  const startedAt = performance.now();
  while (performance.now() - startedAt < timeoutMs) {
    const modelContext = (args.document as Document & { modelContext?: ModelContextLike }).modelContext;
    if (modelContext) return modelContext;
    await new Promise((resolve) => globalThis.setTimeout(resolve, pollMs));
  }
  throw new HearMySiteError(
    'WEBMCP_UNAVAILABLE',
    'This browser does not expose document.modelContext. Hear My Site requires WebMCP.',
  );
}

function resolveWebMcpConfiguration(
  configuration: WebMcpConfiguration,
): ResolvedWebMcpConfiguration {
  const tools = configuration.tools ?? DEFAULT_WEBMCP_TOOLS;
  validateToolIdentities(tools);
  const transcriptWaitMs = configuration.transcriptWaitMs === undefined
    ? null
    : validateTranscriptWait(configuration.transcriptWaitMs);
  return {
    tools: {
      start: { ...tools.start },
      get: { ...tools.get },
      stop: { ...tools.stop },
    },
    allowCredentialInput: configuration.allowCredentialInput ?? false,
    transcriptWaitMs,
  };
}

function validateToolIdentities(tools: WebMcpToolIdentities): void {
  const identities = [tools.start, tools.get, tools.stop];
  const names = identities.map((identity) => identity.name);
  if (new Set(names).size !== names.length) {
    throw new HearMySiteError('INVALID_WEBMCP_TOOL_CONFIG', 'WebMCP tool names must be unique.');
  }
  for (const identity of identities) {
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/u.test(identity.name)) {
      throw new HearMySiteError(
        'INVALID_WEBMCP_TOOL_CONFIG',
        'Each WebMCP tool name must begin with a letter and contain at most 64 letters, numbers, underscores, or hyphens.',
      );
    }
    if (!identity.title.trim() || !identity.description.trim()) {
      throw new HearMySiteError(
        'INVALID_WEBMCP_TOOL_CONFIG',
        'Each WebMCP tool requires a non-empty title and description.',
      );
    }
  }
}

function validateTranscriptWait(value: number): number {
  if (!Number.isInteger(value) || value < 0 || value > 30_000) {
    throw new HearMySiteError(
      'INVALID_WEBMCP_TOOL_CONFIG',
      'transcriptWaitMs must be an integer from 0 through 30000.',
    );
  }
  return value;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCredential(value: unknown): value is Credential {
  if (!isObject(value) || typeof value['value'] !== 'string') return false;
  if (!value['value'] || value['value'].length > 16_384) return false;
  return value['type'] === 'api-key' || value['type'] === 'ephemeral-token';
}

function registrationErrorMessage(error: unknown): string {
  if (error instanceof DOMException) return `${error.name}: ${error.message}`;
  if (error instanceof Error) return error.message;
  return 'The browser rejected one or more tool definitions.';
}
