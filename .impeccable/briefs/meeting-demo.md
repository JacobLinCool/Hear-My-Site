# Meeting Demo Surface Brief

## Direction

The earlier Signal Desk comp remains a palette, material, typography, and media-tile reference only. Its transcript rail and transcription setup topology are superseded by the approved meeting-first direction.

- **THESIS** — The page is a real meeting. WebMCP joins quietly and remains visible only through an honest compact status.
- **OWN-WORLD** — Warm-dark matte planes, warm hairlines, peach action light, mint live state, coral exit state, and compact Manrope typography.
- **STORY** — A concise WebMCP introduction leads into a pre-join preview with media choices; room identity and explicit WebMCP presence frame real participant video; an audio-reactive peach ring confirms live voice input while current speech appears as bounded captions.
- **FIRST VIEWPORT** — A slim operational header sits above a full-width participant grid. No rail competes with the call.
- **FORM** — Responsive one-to-five-person media grid; audio-reactive participant rings plus one purposeful WebMCP listening pulse; explicit unsupported, lobby, connecting, in-room, WebMCP lifecycle, error, and leaving states.

Quality bar: `.impeccable/briefs/signal-desk-quality-bar.md`, excluding its superseded transcript-rail topology.

## Implementation inventory

| Ingredient | Commitment | Medium |
| --- | --- | --- |
| Header | Wave mark, room code, WebMCP state, people count, copy, leave | Semantic HTML, Lucide SVG icons |
| Pre-join preview | Camera preview with microphone and camera toggles that work before permission | Real media plus labeled controls |
| Video stage | Responsive one-to-five-person grid, names and muted/camera states | Real WebRTC `<video>` and CSS grid |
| Voice activity | Ring thickness and secondary wave respond to RMS audio level | Shared Web Audio analyser and CSS custom properties |
| WebMCP presence | Not joined, joining, joined, leaving, and error labels | Polite live status with strict semantic color |
| Meeting transport | Mic and camera beneath the stage; leave remains in header | Buttons with Lucide SVG icons |
| WebMCP tools | `join_meeting`, `follow_meeting`, `leave_meeting` | Adopter-defined `hear-my-site` WebMCP identities |
| Type | Compact Manrope variable hierarchy and tabular room/count data | Self-hosted font package and CSS |
| Responsive topology | Full-width stage; participant tiles become one column on mobile | CSS grid/media queries |

## Non-negotiable behavior

- Browser without `document.modelContext` sees the blocking unsupported surface.
- The room contains no transcript history, provider selector, credential field, mode/vocabulary setup, or transcription start/stop button. Current speech may appear only as a bounded live-caption overlay.
- The lobby header shows only the brand. The lobby never shows an access-included note, provider key field, or token field. `join_meeting` never accepts or returns credentials.
- The pre-join preview always exposes microphone and camera choices, and entering a room preserves those choices.
- Speaking rings use only each tile's real audio track, stop analysis when offscreen or hidden, and never imply diarization or trusted voice identity.
- The header must say whether WebMCP is joined; “ready” is not an acceptable substitute for presence.
- `follow_meeting` retains cursor semantics and may wait up to 20 seconds for the next finalized segment or session-state transition.
- `leave_meeting` stops the WebMCP transcription session and releases local provider/audio-processing resources while retained transcript remains readable.
- Keyboard focus, reduced motion, labeled controls, status announcements, persistent error recovery, and deterministic teardown remain part of the surface.
