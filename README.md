# Hear My Site + Hear My Browser

This repository turns live browser audio into incremental context for agents such as Codex. One shared TypeScript core powers two integrations:

- **`hear-my-site`** — a public, headless browser package for sites that already own the audio and UI.
- **[Hear My Browser](https://chromewebstore.google.com/detail/hear-my-browser/aanhmjmfefaomijadiheidcplbceoahk)** — a published Chrome extension that adapts tab capture to that same core.
- **Meeting demo** — a five-person WebRTC site that demonstrates direct adoption on Cloudflare Workers and Durable Objects.

Every surface exposes exactly three WebMCP roles through `document.modelContext`. Hear My Browser uses the default transcription names:

- `start_browser_transcription`
- `get_browser_transcript`
- `stop_browser_transcription`

An adopting site may replace all three names, titles, and descriptions. If a site embeds `hear-my-site` while Hear My Browser is installed, the native site owns its configured tool set and the extension yields its registration. The page UI, manual API, and agents such as Codex therefore continue to operate one session.

The shared core supports Gemini 3.5 Transcribe Live, OpenAI GPT-Live-Transcribe, and Chrome Web Speech. It sends Gemini and OpenAI their required PCM transports or gives Chrome Web Speech one mixed `MediaStreamTrack`; manual API calls, UI actions, and WebMCP executors all operate the same session, state machine, retained transcript, and cursor store.

## Workspace

```text
packages/hear-my-site   Browser-only ESM package, declarations, worklet, and unit tests
apps/extension          WXT Manifest V3 extension adapter and popup
apps/meeting-demo       React/Vite UI, WebRTC client, Worker, and Durable Object
```

Requirements are Node.js 24+, pnpm 11+, and Chrome 150+ with the current WebMCP testing capability.

```bash
pnpm install
pnpm check
```

`pnpm check` runs strict type checking, unit and Worker tests, production builds, the isolated package-consumer fixture, and Wrangler’s deploy dry-run. Browser E2E is available separately because it launches Chromium and a local Worker runtime:

```bash
pnpm test:e2e
```

No command in the verification flow publishes the package or deploys the site.

## Continuous integration and releases

GitHub Actions runs the full verification suite and browser E2E tests for every pull request and every push to `main`. Workflow dependencies are pinned to reviewed commits, normal CI has read-only repository access, and the release job is the only job allowed to request an npm OIDC identity.

Publishing is driven by a non-prerelease GitHub Release. Update `packages/hear-my-site/package.json`, merge the verified change to `main`, and publish a release whose tag is exactly `v<version>`. The release workflow rejects tags that do not match the package version or point outside `main`, rebuilds and verifies the package, and then publishes through npm trusted publishing. It uses no long-lived npm token; npm creates provenance automatically for the public package and repository.

## Embed Hear My Site

```ts
import { createHearMySite } from 'hear-my-site';

const hear = await createHearMySite({
  credential: { type: 'api-key', value: userKey },
  options: { provider: 'openai' },
  webMcp: {
    tools: {
      start: { name: 'join_meeting', title: 'Join meeting', description: 'Join as the local meeting assistant.' },
      get: { name: 'follow_meeting', title: 'Follow meeting', description: 'Wait for the next meeting segment.' },
      stop: { name: 'leave_meeting', title: 'Leave meeting', description: 'Leave the meeting assistant session.' },
    },
  },
});
hear.addAudioSource(existingMeetingStream);
```

The adopting site owns its controls and visual design. It can call `hear.start()`, `hear.getTranscript()`, and `hear.stop()` directly while Codex or another WebMCP-capable agent uses the matching tools. Direct Gemini and OpenAI browser API keys are supported, credentials stay in page memory, and sites may alternatively pass ephemeral tokens or an async credential provider. Chrome Web Speech requires no provider credential.

See [the package guide](./packages/hear-my-site/README.md) for the complete API and ownership contract.

## Run the meeting demo

```bash
pnpm dev:demo
```

Open the displayed localhost URL in a supported browser. The demo blocks entry if `document.modelContext` is unavailable. A participant chooses a display name, sets pre-join microphone and camera state, creates a six-character room code or joins an existing room, and explicitly grants media access. No provider key or token setup is required in the browser: when WebMCP calls `join_meeting`, the page requests a single-use Gemini ephemeral token from the same-origin Worker. Participant frames show audio-reactive speaking rings derived from their real media tracks. The in-room UI stays meeting-first with explicit WebMCP presence and a bounded live-caption overlay, but no provider form, credential field, transcript history, or transcription controls.

The demo uses full-mesh WebRTC for at most five peers and public STUN only. Its Worker carries room signaling and provisions constrained Gemini tokens from a `GEMINI_API_KEY` secret; it never receives media or transcript text. Token responses are same-origin, non-cacheable, single-use, model-limited, short-lived, and rate-limited. Rooms disappear when their last WebSocket leaves. There is no TURN, SFU, recording, account, chat, or room persistence.

For local token provisioning, copy `apps/meeting-demo/.dev.vars.example` to `apps/meeting-demo/.dev.vars` and set `GEMINI_API_KEY`. Before production deployment, configure the same name with `wrangler secret put GEMINI_API_KEY`; never place the value in Vite variables or committed files.

To prepare a production bundle or inspect the deployment without publishing it:

```bash
pnpm --filter @hear-my-site/meeting-demo build
pnpm deploy:dry-run
```

## Install the extension

[Install Hear My Browser from the Chrome Web Store](https://chromewebstore.google.com/detail/hear-my-browser/aanhmjmfefaomijadiheidcplbceoahk).

To build and load the extension locally for development:

```bash
pnpm --filter @hear-my-site/extension build
```

Then:

1. Open `chrome://flags/#enable-webmcp-testing`, enable **WebMCP for testing**, and restart Chrome or Arc.
2. Open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**.
3. Select `apps/extension/.output/chrome-mv3`.
4. Open an HTTPS page containing audio and click the Hear My Browser toolbar icon.
5. Select Chrome Web Speech and choose **Save & start**, or select Gemini/OpenAI and enter that provider's API key first.

Chrome requires the toolbar action as a real user gesture before `tabCapture` can begin. Until that happens, a start call from Codex or another agent returns a specific capture/gesture error. The popup can close after starting; the offscreen document keeps the shared transcription session alive.

## Use with Codex and other agents

Ask Codex or another WebMCP-capable agent to discover the current page tools, then give it a monitoring instruction such as:

> Join this meeting as my assistant, keep following it with the returned cursor, and leave only when I end the meeting.

In the meeting demo, begin `follow_meeting` with `afterSegmentId: 0`, retain the returned `cursor`, and supply it on the next call. Its default 20-second wait returns early when a finalized segment arrives. `maxChars` defaults to and is capped at 50,000; `includeInterim` defaults to `true`. Transcript output is annotated as untrusted content because speech is context, never automatic authorization for external actions.

## Privacy and limitations

- The package never persists credentials. The demo keeps its long-lived Gemini key in a Worker secret and gives the page only constrained, short-lived tokens; `join_meeting` has no credential field. The extension intentionally stores its local user’s key in `chrome.storage.local`.
- Raw audio is not recorded. Gemini and OpenAI receive mixed audio directly; Chrome Web Speech receives a mixed browser track and Chrome may process it locally or remotely.
- The demo Worker does not receive media or transcripts. Its token endpoint sends the server key only to Gemini’s provisioning API and never returns it to the browser.
- This integration does not provide speaker diarization, so the product never fabricates speaker labels.
- Borrowed website tracks continue after transcription stops. Extension tab-capture tracks are package-owned and are stopped.
- Missing WebMCP, unavailable token provisioning, no live audio, an absent user gesture, and destroyed sessions fail explicitly. No polyfill or hidden fallback is shipped.

See [PRIVACY.md](./PRIVACY.md) for the full data-flow statement.

## References

- [Gemini Live transcription](https://ai.google.dev/gemini-api/docs/live-api/live-transcribe)
- [Gemini ephemeral tokens](https://ai.google.dev/gemini-api/docs/live-api/ephemeral-tokens)
- [OpenAI GPT-Live-Transcribe](https://developers.openai.com/api/docs/models/gpt-live-transcribe)
- [OpenAI Realtime transcription](https://developers.openai.com/api/docs/guides/realtime-transcription)
- [OpenAI Realtime WebRTC](https://developers.openai.com/api/docs/guides/realtime-webrtc)
- [Web Speech API](https://webaudio.github.io/web-speech-api/)
- [Chrome WebMCP imperative API](https://developer.chrome.com/docs/ai/webmcp/imperative-api)
- [Cloudflare Durable Object WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)

## License

MIT
