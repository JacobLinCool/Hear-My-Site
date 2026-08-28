# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Delegated and confirmed: a pnpm monorepo with a browser-only TypeScript ESM package, a WXT Manifest V3 extension, and a React/Vite application deployed with Cloudflare Workers and Durable Objects.

## Users

- Website developers who want to make live transcription available to agents such as Codex without requiring visitors to install an extension.
- People watching lessons, webinars, or attending browser meetings who want Codex or another agent to answer questions from what has just been said.
- Local extension users who need the same capability on sites they do not control.

## Product Purpose

Hear My Site turns audio already available in a browser page into private, incremental context that agents such as Codex can access through WebMCP. Success means an adopting site can add the headless capability with a small integration, own all of its UI, and name the three WebMCP tools in the language of its product.

## Positioning

The package owns one shared transcription state machine, provider transports, cursor store, multi-source audio mixer, and WebMCP contract. A site can feed its existing WebRTC tracks directly into that core, so the transcript and credentials remain in each participant's browser while Codex and other agents use a stable tool interface.

## Operating Context

The product is used during live or long-running browser audio: online meetings, video lessons, talks, and webinars. The headless package runs inside the adopting page. The extension adapts Chrome tab capture. The meeting demo proves direct site adoption with up to five full-mesh WebRTC participants.

## Capabilities and Constraints

- Exactly three WebMCP roles: start the local session, retrieve incremental results, and stop the local session. Adopters may replace every role's name, title, and description as one validated identity set.
- Chrome 150+ and the current `document.modelContext` imperative API are required. There is no polyfill or no-WebMCP mode.
- Gemini 3.5 Transcribe Live receives 16 kHz mono PCM16 chunks; OpenAI GPT-Live-Transcribe receives 24 kHz mono PCM16 over WebRTC; Chrome Web Speech receives one mixed `MediaStreamTrack`.
- Gemini and OpenAI accept a direct browser API key or ephemeral token. Chrome Web Speech requires no credential and may be processed locally or remotely by Chrome. No provider silently switches to another provider.
- Credentials are either an API key, an ephemeral token, or an asynchronous provider. Adopters may explicitly allow the start-role tool to receive a credential supplied by Codex or another calling agent; the package never persists or returns credentials.
- Adopters may configure bounded, cancellable transcript waits up to 30 seconds so Codex or another agent can follow a live session without wasteful polling.
- The meeting demo is fixed to Gemini and automatically requests constrained, single-use ephemeral tokens from its same-origin Worker. Visitors never supply an API key or token, and WebMCP never accepts or returns credentials. Participant tiles use real local audio levels for speaking feedback; while WebMCP is joined, the room also shows a bounded live-caption overlay and explicit WebMCP presence.
- Default transcription settings are VERBATIM mode, automatic language detection, empty custom vocabulary, a 50,000-character query limit, and interim results included.
- The demo uses public STUN and full-mesh WebRTC only. It has no TURN, SFU, shared transcript, account system, chat, recording, or room persistence.
- The demo is deployable to Cloudflare Workers. Publishing the npm package remains outside this repository workflow.

## Brand Commitments

Hear My Site is the embeddable member of the Hear My Browser family. The package is headless and framework-agnostic; adopting sites own their components, CSS, and interaction design. The public demo is English-language and should feel direct, capable, privacy-conscious, and technically credible.

## Evidence on Hand

- A working WXT extension with popup, tab capture, offscreen audio processing, Gemini, OpenAI, and Chrome Web Speech transports, WebMCP registration, and regression tests.
- Existing extension icon assets under `public/icons/`.
- Official Gemini Live transcription, OpenAI Realtime transcription/WebRTC, Chrome WebMCP imperative API, and Cloudflare Durable Object Hibernation WebSocket documentation.
- No customer logos, testimonials, adoption counts, latency claims, or production deployment claims are available and none may be fabricated.

## Product Principles

- One core contract: manual calls and WebMCP tools operate the same session and cursor state.
- Private by construction: media and transcripts never pass through the Worker; the demo’s long-lived Gemini key stays in a Worker secret and only short-lived constrained tokens reach participant pages.
- Explicit control: capture starts through a user action or a tool call from Codex or another agent, and resource ownership is always observable and deterministic.
- Honest constraints: required provider capabilities and unavailable network paths fail clearly. Unsupported optional recognition enhancements are ignored without preventing basic transcription.
- Integrator ownership: the package provides behavior and lifecycle, never product UI.

## Accessibility & Inclusion

The demo must be keyboard operable, provide visible focus, expose useful labels and live status to assistive technology, respect reduced motion, and remain usable from mobile through desktop layouts.
