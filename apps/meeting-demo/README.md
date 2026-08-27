# Hear My Site meeting demo

An English public showcase for `hear-my-site`: React/Vite in the browser, a Cloudflare Worker for routing and security headers, and one hibernating Durable Object per six-character room code.

```bash
pnpm dev
pnpm test
pnpm test:e2e
pnpm build
pnpm deploy:dry-run
```

The room is a five-peer full mesh with public STUN only. Visitors can choose their pre-join microphone and camera state, and never configure a provider key or token. Participant frames show audio-reactive speaking rings derived from real media tracks. When WebMCP joins, the page’s async credential provider requests a constrained, single-use Gemini ephemeral token from the same-origin Worker. The meeting-first room shows explicit WebMCP presence and a bounded live-caption overlay without exposing transcript history or configuration. The headless package exposes `join_meeting`, `follow_meeting`, and `leave_meeting`; the join tool never accepts credentials, and the follow tool waits up to 20 seconds for the next finalized segment. The Worker relays validated membership, SDP, and ICE messages and provisions tokens, but never receives media or transcript text.

For local development, copy `.dev.vars.example` to `.dev.vars` and set `GEMINI_API_KEY`. For production, create the Worker secret with `pnpm exec wrangler secret put GEMINI_API_KEY`. The configured rate-limit binding caps token issuance per client.
