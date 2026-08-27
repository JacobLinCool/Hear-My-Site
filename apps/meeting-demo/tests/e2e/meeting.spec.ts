import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

test('two peers share media while UI and WebMCP operate one transcription session', async ({ browser }) => {
  const sessions: BrowserContext[] = [];
  try {
    const host = await openParticipant(browser, sessions, 'Ada', true);
    await expect(host.getByText('WebMCP tools')).toBeVisible();
    await expect(host.getByText('Agent access included')).toHaveCount(0);
    await expect(host.getByText('Local-first transcription')).toHaveCount(0);
    await expect(host.getByLabel('Provider credential')).toHaveCount(0);
    await host.getByRole('button', { name: 'Mute microphone' }).click();
    await host.getByRole('button', { name: 'Turn camera off' }).click();
    await expect(host.getByRole('button', { name: 'Unmute microphone' })).toBeVisible();
    await expect(host.getByRole('button', { name: 'Turn camera on' })).toBeVisible();
    await host.getByRole('button', { name: 'Create a room' }).click();
    await expect(host.getByRole('button', { name: 'Unmute', exact: true })).toBeVisible();
    await expect(host.getByRole('button', { name: 'Camera on', exact: true })).toBeVisible();
    await expect(host.getByRole('status')).toHaveText('WebMCP not joined');
    await installVoiceActivityFixture(host);
    await host.getByRole('button', { name: 'Unmute', exact: true }).click();
    await host.evaluate(() => {
      (window as typeof window & { __VOICE_TEST_ACTIVE__: boolean }).__VOICE_TEST_ACTIVE__ = true;
    });
    await expect(host.getByTestId('local-tile')).toHaveClass(/is-speaking/);
    await host.evaluate(() => {
      (window as typeof window & { __VOICE_TEST_ACTIVE__: boolean }).__VOICE_TEST_ACTIVE__ = false;
    });
    await host.getByRole('button', { name: 'Mute', exact: true }).click();
    await expect(host.getByTestId('local-tile')).not.toHaveClass(/is-speaking/);
    const ownership = await host.evaluate(() => ({
      extensionYielded: (window as unknown as { __EXTENSION_YIELDED__: boolean }).__EXTENSION_YIELDED__,
      names: [
        ...(window as unknown as {
          __WEBMCP_TEST_TOOLS__: Map<string, unknown>;
        }).__WEBMCP_TEST_TOOLS__.keys(),
      ].sort(),
    }));
    expect(ownership).toEqual({
      extensionYielded: true,
      names: [
        'follow_meeting',
        'join_meeting',
        'leave_meeting',
      ],
    });
    const code = await host.locator('.room-code').innerText();

    const guest = await openParticipant(browser, sessions, 'Grace');
    await guest.getByLabel('Room code').fill(code);
    await guest.getByRole('button', { name: /^Join/ }).click();

    await expect(host.getByTestId('remote-tile')).toHaveCount(1);
    await expect(guest.getByTestId('remote-tile')).toHaveCount(1);
    await guest.getByRole('button', { name: 'Mute' }).click();
    await expect(guest.getByRole('button', { name: 'Unmute' })).toBeVisible();
    await guest.getByRole('button', { name: 'Camera off' }).click();
    await expect(guest.getByRole('button', { name: 'Camera on' })).toBeVisible();

    const toolResult = await host.evaluate(async () => {
      const registry = (window as unknown as {
        __WEBMCP_TEST_TOOLS__: Map<string, {
          execute(input: unknown): unknown;
          inputSchema: { properties?: Record<string, unknown> };
        }>;
      }).__WEBMCP_TEST_TOOLS__;
      const join = registry.get('join_meeting');
      const follow = registry.get('follow_meeting');
      if (!join || !follow) throw new Error('Meeting WebMCP tools were not registered.');
      const joined = await join.execute({});
      return {
        names: [...registry.keys()].sort(),
        acceptsCredential: Boolean(join.inputSchema.properties?.['credential']),
        joined,
        result: await follow.execute({ afterSegmentId: 0, maxChars: 50_000, includeInterim: true }),
      };
    });
    expect(toolResult.names).toEqual([
      'follow_meeting',
      'join_meeting',
      'leave_meeting',
    ]);
    expect(toolResult.acceptsCredential).toBe(false);
    expect(toolResult.joined).toMatchObject({ ok: true, code: 'TRANSCRIPTION_STARTED' });
    expect(toolResult.result).toMatchObject({
      ok: true,
      data: { cursor: 1, segments: [{ text: 'Shared session transcript from the test transport.' }] },
    });
    await expect(host.getByRole('status')).toHaveText('WebMCP joined');
    await expect(host.getByTestId('live-captions')).toContainText('Shared session transcript from the test transport.');

    await guest.getByRole('button', { name: 'Leave meeting' }).click();
    await expect(host.getByTestId('remote-tile')).toHaveCount(0);
  } finally {
    await Promise.all(sessions.map((context) => context.close()));
  }
});

test('five participants form a full mesh and all remote tiles appear', async ({ browser }) => {
  const sessions: BrowserContext[] = [];
  try {
    const host = await openParticipant(browser, sessions, 'Host');
    await host.getByRole('button', { name: 'Create a room' }).click();
    const code = await host.locator('.room-code').innerText();

    for (const name of ['Lin', 'Sam', 'Mina', 'Noor']) {
      const guest = await openParticipant(browser, sessions, name);
      await guest.getByLabel('Room code').fill(code);
      await guest.getByRole('button', { name: /^Join/ }).click();
      await expect(guest.getByRole('status')).toHaveText('WebMCP not joined');
    }

    await expect(host.getByTestId('remote-tile')).toHaveCount(4);
    await expect(host.locator('.people-count')).toContainText('5/5');
  } finally {
    await Promise.all(sessions.map((context) => context.close()));
  }
});

async function openParticipant(
  browser: Browser,
  sessions: BrowserContext[],
  name: string,
  extensionRegistered = false,
): Promise<Page> {
  const context = await browser.newContext({ permissions: ['camera', 'microphone'] });
  sessions.push(context);
  const page = await context.newPage();
  await installWebMcpContext(page, extensionRegistered);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Create a room' })).toBeVisible();
  await page.getByLabel('Display name').fill(name);
  return page;
}

async function installWebMcpContext(page: Page, extensionRegistered: boolean): Promise<void> {
  await page.addInitScript((shouldRegisterExtension) => {
    const registry = new Map<string, { execute(input: unknown): unknown }>();
    Object.defineProperty(window, '__WEBMCP_TEST_TOOLS__', { value: registry });
    Object.defineProperty(Document.prototype, 'modelContext', {
      configurable: true,
      get() {
        return {
          registerTool(tool: { name: string; execute(input: unknown): unknown }, options: { signal: AbortSignal }) {
            if (registry.has(tool.name)) {
              throw new DOMException(`Duplicate tool name: ${tool.name}`, 'InvalidStateError');
            }
            registry.set(tool.name, tool);
            options.signal.addEventListener('abort', () => {
              if (registry.get(tool.name) === tool) registry.delete(tool.name);
            }, { once: true });
          },
        };
      },
    });
    if (!shouldRegisterExtension) return;

    const controller = new AbortController();
    Object.defineProperty(window, Symbol.for('hear-my-site.webmcp.registration'), {
      configurable: true,
      value: { owner: 'extension', controller },
      writable: true,
    });
    Object.defineProperty(window, '__EXTENSION_YIELDED__', {
      get: () => controller.signal.aborted,
    });
    for (const name of [
      'start_browser_transcription',
      'get_browser_transcript',
      'stop_browser_transcription',
    ]) {
      const tool = { execute: () => ({ ok: true, code: 'EXTENSION' }) };
      registry.set(name, tool);
      controller.signal.addEventListener('abort', () => {
        if (registry.get(name) === tool) registry.delete(name);
      }, { once: true });
    }
  }, extensionRegistered);
}

async function installVoiceActivityFixture(page: Page): Promise<void> {
  await page.evaluate(() => {
    const testWindow = window as typeof window & { __VOICE_TEST_ACTIVE__: boolean };
    testWindow.__VOICE_TEST_ACTIVE__ = false;
    AnalyserNode.prototype.getByteTimeDomainData = (samples): void => {
      const active = testWindow.__VOICE_TEST_ACTIVE__;
      for (let index = 0; index < samples.length; index += 1) {
        samples[index] = active ? (index % 2 === 0 ? 96 : 160) : 128;
      }
    };
  });
}
