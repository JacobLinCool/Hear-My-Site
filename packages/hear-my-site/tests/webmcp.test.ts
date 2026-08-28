import { describe, expect, it, vi } from 'vitest';

import { createHearMySite } from '../src/index';
import { createWebMcpTools, waitForModelContext, WEBMCP_TOOL_NAMES } from '../src/webmcp';
import {
  acquireWebMcpRegistration,
  releaseWebMcpRegistration,
} from '../src/webmcp-ownership';

describe('WebMCP contract', () => {
  it('exposes exactly three tools with cursor defaults and untrusted transcript annotations', () => {
    const executor = {
      start: vi.fn(async () => ({ ok: true as const, code: 'OK', message: 'ok', data: {} as never })),
      get: vi.fn(() => ({ ok: true as const, code: 'OK', message: 'ok', data: {} as never })),
      stop: vi.fn(async () => ({ ok: true as const, code: 'OK', message: 'ok', data: {} as never })),
    };
    const tools = createWebMcpTools(executor);
    expect(tools.map((tool) => tool.name)).toEqual(Object.values(WEBMCP_TOOL_NAMES));
    expect(tools).toHaveLength(3);
    expect(tools[1]?.annotations.untrustedContentHint).toBe(true);
    expect(tools[1]?.inputSchema).toMatchObject({
      properties: { maxChars: { default: 50_000 }, includeInterim: { default: true } },
    });
    expect(tools[0]?.inputSchema).toMatchObject({
      properties: { provider: { enum: ['gemini', 'openai', 'web-speech'] } },
    });
  });

  it('lets an adopter replace all tool identities and opt into agent credentials and waiting', () => {
    const executor = {
      start: vi.fn(async () => ({ ok: true as const, code: 'OK', message: 'ok', data: {} as never })),
      get: vi.fn(() => ({ ok: true as const, code: 'OK', message: 'ok', data: {} as never })),
      stop: vi.fn(async () => ({ ok: true as const, code: 'OK', message: 'ok', data: {} as never })),
    };
    const tools = createWebMcpTools(executor, {
      allowCredentialInput: true,
      transcriptWaitMs: 20_000,
      tools: {
        start: { name: 'join_meeting', title: 'Join meeting', description: 'Join as an assistant.' },
        get: { name: 'follow_meeting', title: 'Follow meeting', description: 'Wait for meeting context.' },
        stop: { name: 'leave_meeting', title: 'Leave meeting', description: 'Leave as an assistant.' },
      },
    });

    expect(tools.map((tool) => tool.name)).toEqual([
      'join_meeting',
      'follow_meeting',
      'leave_meeting',
    ]);
    expect(tools[0]?.inputSchema).toMatchObject({
      properties: { credential: { required: ['type', 'value'] } },
    });
    expect(tools[1]?.inputSchema).toMatchObject({
      properties: { waitMs: { default: 20_000, maximum: 30_000 } },
    });
  });

  it('rejects ambiguous adopter tool identities before registration', () => {
    const executor = {
      start: vi.fn(async () => ({ ok: true as const, code: 'OK', message: 'ok', data: {} as never })),
      get: vi.fn(() => ({ ok: true as const, code: 'OK', message: 'ok', data: {} as never })),
      stop: vi.fn(async () => ({ ok: true as const, code: 'OK', message: 'ok', data: {} as never })),
    };
    expect(() => createWebMcpTools(executor, {
      tools: {
        start: { name: 'meeting', title: 'Join', description: 'Join.' },
        get: { name: 'meeting', title: 'Follow', description: 'Follow.' },
        stop: { name: 'leave', title: 'Leave', description: 'Leave.' },
      },
    })).toThrow(/must be unique/u);
  });

  it('forwards WebMCP AbortSignal to the start and stop executors', async () => {
    const executor = {
      start: vi.fn(async () => ({ ok: true as const, code: 'OK', message: 'ok', data: {} as never })),
      get: vi.fn(() => ({ ok: true as const, code: 'OK', message: 'ok', data: {} as never })),
      stop: vi.fn(async () => ({ ok: true as const, code: 'OK', message: 'ok', data: {} as never })),
    };
    const signal = new AbortController().signal;
    const tools = createWebMcpTools(executor);
    await tools[0]?.execute({}, { signal });
    await tools[1]?.execute({ afterSegmentId: 4 }, { signal });
    await tools[2]?.execute({}, { signal });
    expect(executor.start).toHaveBeenCalledWith({}, signal);
    expect(executor.get).toHaveBeenCalledWith({ afterSegmentId: 4 }, signal);
    expect(executor.stop).toHaveBeenCalledWith(signal);
  });

  it('registers and unregisters all tools through one lifecycle signal', async () => {
    const registrations: Array<{ name: string; signal: AbortSignal }> = [];
    const modelContext = {
      registerTool: vi.fn((tool: { name: string }, options: { signal: AbortSignal }) => {
        registrations.push({ name: tool.name, signal: options.signal });
      }),
    };
    vi.stubGlobal('document', { modelContext });
    const hear = await createHearMySite();
    expect(registrations.map((entry) => entry.name)).toEqual(Object.values(WEBMCP_TOOL_NAMES));
    expect(registrations.every((entry) => !entry.signal.aborted)).toBe(true);
    await hear.destroy();
    expect(registrations.every((entry) => entry.signal.aborted)).toBe(true);
  });

  it('fails when the required WebMCP context does not appear', async () => {
    await expect(waitForModelContext({
      document: {} as Document,
      timeoutMs: 2,
      pollMs: 1,
    })).rejects.toMatchObject({ code: 'WEBMCP_UNAVAILABLE' });
  });

  it('preserves the browser registration failure and aborts partial registrations', async () => {
    const signals: AbortSignal[] = [];
    const modelContext = {
      registerTool: vi.fn((_tool: unknown, options: { signal: AbortSignal }) => {
        signals.push(options.signal);
        return Promise.reject(new DOMException('Origin isolation is required.', 'SecurityError'));
      }),
    };
    vi.stubGlobal('document', { modelContext });
    await expect(createHearMySite()).rejects.toMatchObject({
      code: 'WEBMCP_REGISTRATION_FAILED',
      message: expect.stringContaining('SecurityError: Origin isolation is required.'),
    });
    expect(signals).toHaveLength(3);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });

  it('lets a native site atomically take ownership from the extension', async () => {
    const registered = new Map<
      string,
      { tool: ReturnType<typeof createWebMcpTools>[number]; signal: AbortSignal }
    >();
    const modelContext = {
      registerTool: vi.fn((
        tool: ReturnType<typeof createWebMcpTools>[number],
        options: { signal: AbortSignal },
      ) => {
        if (registered.has(tool.name)) {
          return Promise.reject(new DOMException('Duplicate tool name', 'InvalidStateError'));
        }
        registered.set(tool.name, { tool, signal: options.signal });
        options.signal.addEventListener('abort', () => {
          if (registered.get(tool.name)?.tool === tool) registered.delete(tool.name);
        }, { once: true });
      }),
    };
    vi.stubGlobal('document', { modelContext });

    const extensionController = new AbortController();
    const extensionLease = acquireWebMcpRegistration(
      globalThis,
      'extension',
      extensionController,
    );
    expect(extensionLease).not.toBeNull();
    const extensionTools = createWebMcpTools({
      start: vi.fn(async () => ({
        ok: true as const,
        code: 'EXTENSION',
        message: 'extension',
        data: {} as never,
      })),
      get: vi.fn(() => ({
        ok: true as const,
        code: 'EXTENSION',
        message: 'extension',
        data: {} as never,
      })),
      stop: vi.fn(async () => ({
        ok: true as const,
        code: 'EXTENSION',
        message: 'extension',
        data: {} as never,
      })),
    });
    await Promise.all(extensionTools.map((tool) => modelContext.registerTool(tool, {
      signal: extensionController.signal,
    })));

    const hear = await createHearMySite();
    expect(extensionController.signal.aborted).toBe(true);
    expect([...registered.keys()]).toEqual(Object.values(WEBMCP_TOOL_NAMES));
    await expect(
      registered.get(WEBMCP_TOOL_NAMES.start)?.tool.execute({}),
    ).resolves.toMatchObject({ ok: false, code: 'MISSING_CREDENTIAL' });

    const lateExtension = acquireWebMcpRegistration(
      globalThis,
      'extension',
      new AbortController(),
    );
    expect(lateExtension).toBeNull();
    await hear.destroy();
    expect(registered.size).toBe(0);
    if (extensionLease) releaseWebMcpRegistration(globalThis, extensionLease);
  });
});
