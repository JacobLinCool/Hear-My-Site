# Privacy

Hear My Site and Hear My Browser process only the data required to transcribe audio that the user or adopting website explicitly supplies.

## Shared transcription core

- **Audio:** mixed locally. Gemini and OpenAI receive 16-bit PCM through their live APIs; Chrome Web Speech receives one mixed browser audio track and Chrome determines whether recognition runs locally or remotely.
- **Transcript:** received from the selected provider and retained in the current in-browser session state for incremental reads.
- **Credential:** Gemini and OpenAI accept an API key, constrained ephemeral token, or async provider result. The package keeps it in memory only and clears it on `destroy()`. Chrome Web Speech requires no credential.
- **Preferences:** language hint, Smart or Verbatim mode, and optional vocabulary are kept on the package instance.

The package has no analytics, advertising, telemetry, remote logging, developer backend, or persistence. It does not record raw audio or inspect page content.

## Meeting demo

The demo does not ask visitors for provider credentials. Its long-lived Gemini API key is stored as a Cloudflare Worker secret and sent only to Gemini’s official token-provisioning endpoint. When Codex or another agent invokes `join_meeting`, or when that connection rotates, the same-origin Worker returns a single-use ephemeral token that is limited to `gemini-3.5-transcribe-live`, text output, a one-minute session-start window, and a twelve-minute lifetime. The response is not cacheable; the token stays in page memory and is never accepted or returned by WebMCP tools, stored by the browser, or logged by the application.

The token endpoint requires a same-origin POST and applies a per-client rate limit using the transient Cloudflare connecting IP. The application does not persist that address. Cloudflare may process request metadata under its own service terms.

The Worker processes only:

- a six-character room code;
- a generated peer ID and validated display name;
- active room membership;
- WebRTC offer, answer, and ICE signaling frames.
- same-origin token requests and their transient rate-limit key.

Media travels peer-to-peer through WebRTC. The demo configures public STUN but no TURN, SFU, recording, or media relay. Durable Object WebSocket attachments exist only while the room is active; no room history is stored, and the room becomes invalid when the last participant leaves.

## Extension adapter

The extension intentionally differs from the headless package in two local-storage responsibilities:

- The selected provider and transcription preferences are stored in `chrome.storage.local` for that browser profile. A user-supplied API key is stored only when Gemini or OpenAI is selected; Chrome Web Speech stores no provider credential.
- Transcript state is stored in `chrome.storage.session` and does not survive a browser restart.

The extension captures tab audio only after a toolbar user gesture. Stopping closes the selected provider transport, stops package-owned tab-capture tracks, and closes its audio processing graph. A page can read or stop only the session owned by that tab. Uninstalling removes browser-managed extension storage.

## Network destinations

- Gemini audio/configuration: `wss://generativelanguage.googleapis.com`
- Gemini ephemeral-token provisioning: `https://generativelanguage.googleapis.com/v1beta/auth_tokens`
- OpenAI session setup and WebRTC media/data: `https://api.openai.com`
- Chrome Web Speech: browser-managed speech recognition; Chrome may process audio locally or use a browser-managed remote service
- Demo signaling: the demo’s own same-origin WebSocket endpoint
- WebRTC connectivity checks: the configured public Google STUN endpoint

Use of Gemini, OpenAI, Chrome speech recognition, and public STUN is governed by the applicable service terms and privacy policies.

## Browser permissions

The meeting demo requests same-origin camera and microphone access. The extension requests `tabCapture`, `offscreen`, and `storage`, plus host access needed to register WebMCP tools on supported pages.
