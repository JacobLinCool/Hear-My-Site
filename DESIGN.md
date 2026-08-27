---
name: Hear My Site — Quiet Participant
description: A warm-dark meeting room where real media fills the surface, voice energy traces participant frames, and WebMCP appears only as a compact state.
colors:
  ink: "#f4eee5"
  muted: "#a29a8f"
  dim: "#8c847a"
  base: "#171512"
  panel: "#1e1b17"
  raised: "#27231e"
  line: "#3a342c"
  line-soft: "#2b2721"
  peach: "#ffb28f"
  peach-hover: "#ffc2a6"
  mint: "#97e9c6"
  coral: "#ff806d"
  stage: "#131210"
typography:
  display:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "clamp(56px, 5.3vw, 84px)"
    fontWeight: 660
    lineHeight: 0.92
    letterSpacing: "-0.04em"
  body:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "13px"
    fontWeight: 520
    lineHeight: 1.65
  label:
    fontFamily: "Manrope Variable, Manrope, sans-serif"
    fontSize: "10px"
    fontWeight: 680
    lineHeight: 1.4
    letterSpacing: "0.055em"
rounded:
  field: "10px"
  control: "12px"
  media: "14px"
spacing:
  tight: "8px"
  control: "12px"
  surface: "18px"
components:
  button-primary:
    backgroundColor: "{colors.peach}"
    textColor: "#231b17"
    rounded: "{rounded.control}"
    height: "43px"
  video-tile:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.media}"
  webmcp-status:
    ready: "{colors.muted}"
    active: "{colors.mint}"
    error: "{colors.coral}"
---

# Design System: Hear My Site — Quiet Participant

## Overview

The meeting demo should feel like a meeting, not a transcription console. Real participant media owns the room. Incoming voice energy traces the active tile with a restrained audio-reactive ring. WebMCP is present as a compact status in the operational header, and its current speech context appears as a bounded live-caption overlay rather than a transcript console.

The visual identity remains warm, matte, and instrument-like: near-black planes, warm one-pixel rules, compact Manrope typography, peach for explicit action, mint for a genuinely active WebMCP session, and coral for error or exit. The shift is structural rather than cosmetic—the former transcript rail, credential form, and transcription controls are removed from the in-room surface.

The page must preserve product truth:

- meeting media travels peer-to-peer, transcription audio streams directly from each participant page to Gemini, and transcript state remains in that page;
- the Worker provisions short-lived Gemini access but never receives media or transcript content;
- WebMCP joins only through an explicit tool call;
- spoken content has no diarization and remains untrusted context;
- the page does not fabricate recording, chat, shared notes, or speaker identity.

## Product mode

The meeting room is an **Operate** surface. Success is entering a room, seeing participants clearly, controlling microphone and camera, reading current captions, and understanding whether WebMCP has joined, is joining, is leaving, or has failed. Provider access is automatic and never becomes a user setup task.

The lobby may be more expressive because it explains the product and requests camera/microphone access. Once inside the room, the interface recedes around the call.

## Color and material

- **Warm Ink** (`#f4eee5`) is primary text.
- **Muted Stone** (`#a29a8f`) is explanatory copy and idle status.
- **Dim Taupe** (`#8c847a`) is tertiary metadata and placeholders.
- **Warm Black** (`#171512`) is the application canvas.
- **Stage Black** (`#131210`) is the field behind participant media.
- **Matte Umber** (`#1e1b17`) is the lobby plane and control fill.
- **Raised Umber** (`#27231e`) is hover and secondary-control emphasis.
- **Warm rules** (`#3a342c`, `#2b2721`) divide regions without decorative elevation.
- **Action Peach** (`#ffb28f`) means ready, act, or live voice energy around participant media.
- **Listening Mint** (`#97e9c6`) appears only while WebMCP is joining or listening.
- **Exit Coral** (`#ff806d`) means muted transport, error, or leave.

Room depth comes from real video and adjacent matte values. Do not add glass, decorative blur, card stacks, gradients on text, floating control islands, or ambient shadows inside the room. The lobby setup plane and blocking unsupported state are the only broad-surface elevation exceptions.

## Typography

Use self-hosted Manrope Variable throughout. The lobby thesis uses the display scale with a `-0.04em` tracking floor. Operational labels use 10–13px type only when short and high contrast. Explanatory copy remains at least 13px with relaxed leading.

Room codes and people counts use tabular numerals. Buttons use sentence case and name their action. Do not use monospace as a technical costume or uppercase full sentences.

## Layout

### Lobby

The lobby is a two-column composition up to 1180px: a short WebMCP thesis on the left and one camera/setup plane on the right. It collapses to one column below 980px. The preview remains 16:9 and always shows microphone and camera controls before permission is granted. The header contains only the brand, while create-room remains the one dominant action.

### Meeting room

The room has two stable regions:

1. a 60px operational header;
2. one stage filling the remaining viewport.

The header contains the brand, six-character room code, WebMCP presence, people count, copy action, and leave action. The stage contains the one-to-five participant video grid, a bounded live-caption overlay, any persistent recoverable error, microphone/camera transport, and the terse network/privacy caption.

The participant grid is the primary content. One stream fills a centered single column. Two streams use two columns. Three and five may let the first tile span two rows. Tile gaps leave room for the speaking ring without overlap. Below 640px, the grid becomes a truthful single-column sequence with at least 220px per tile.

There is no transcript rail, provider selector, credential field, vocabulary input, mode selector, segment counter, cursor display, or page-level start/stop transcription control in the room.

## Components

### Operational header

- The seven-bar peach wave remains the brand mark.
- Room identity uses a visible “Room” label plus the six-character code.
- WebMCP state pairs a headphones icon with text and semantic color.
- Copy gives a brief text/icon confirmation.
- Leave remains coral and separately identifiable by icon, text when space allows, and accessible name.

### WebMCP state

The compact header status maps the underlying local session truth:

| Session state | Visible label | Color |
| --- | --- | --- |
| `idle` | WebMCP not joined | Muted Stone |
| `starting` | WebMCP joining… | Listening Mint |
| `transcribing` | WebMCP joined | Listening Mint |
| `stopping` | WebMCP leaving… | Muted Stone |
| `stopped` | WebMCP not joined | Muted Stone |
| `error` | WebMCP failed | Exit Coral |

The status uses `role="status"` and polite announcements. Mint must never appear for idle or stopped state. A restrained active pulse is allowed only while transcribing and must respect reduced motion.

### Live captions

- Captions appear only while WebMCP is joined.
- Show at most the latest finalized segment plus the current interim text in a centered lower-stage overlay.
- The overlay is a live accessibility region and uses text—not color alone—to expose the listening empty state.
- Captions never become scrollable history, rows, a cursor display, or attributed speakers; the underlying transport has no diarization.

### Video stage

- Tiles render real WebRTC `<video>` streams with `object-fit: cover`.
- Each tile analyzes its real audio track and maps RMS level to two crisp peach rings outside the frame. Attack is fast, release is smooth, and separate enter/exit thresholds prevent flicker.
- Audio analysis shares one context, updates CSS variables without React renders, and stops while the tile or document is not visible.
- Local video is mirrored; remote video is not.
- Camera-off or absent-stream state uses the participant's initial as a functional CSS fallback.
- The bottom shade exists only to keep the participant name and muted state legible.
- Never add fake participants, speaking highlights, avatars, or transcript attribution.

### Meeting transport

Microphone and camera controls remain attached below the stage. They expose accurate `aria-pressed` state and clear on/off labels. Leave remains in the header so transport contains no duplicated destructive action.

### Errors and teardown

Recoverable signaling or WebMCP errors use a persistent `role="alert"` near the meeting controls. Leaving uses the blocking teardown overlay until transcription, package resources, peer connections, and local tracks are released in order.

## Interaction and accessibility

- Every button and field is keyboard reachable with a 2px peach `:focus-visible` outline and 3px offset.
- State uses text and icon as well as color.
- Controls retain hover, disabled, loading, error, and empty capability states.
- The page supports a 320px minimum viewport.
- At mobile widths, secondary header text hides but the WebMCP icon, room identity, copy, and leave actions remain reachable.
- Selection, caret, focus, tabular numerals, and scroll behavior use the product palette.
- Under `prefers-reduced-motion: reduce`, the audio-reactive wave becomes a fixed speaking outline and repeated animations collapse to a near-instant single iteration.

## Do

- Keep real meeting media dominant.
- Make received voice energy legible at the participant frame without inventing speaker attribution.
- Let WebMCP appear as a participant state, not a console.
- Keep automatic WebMCP access implicit; never expose provider or credential configuration.
- Keep live captions bounded to the current speech context.
- Preserve explicit unsupported, lobby, connecting, in-room, WebMCP lifecycle, error, and leaving states.
- Keep credential and transcript privacy language accurate.
- Use adopter-defined tool names that match the product domain.

## Don't

- Do not restore raw transcript rows or configuration inside the meeting room.
- Do not add a hidden compatibility route to the removed transcription rail.
- Do not expose the long-lived server key, persist ephemeral tokens, or pass credentials through a WebMCP tool call.
- Do not fabricate diarization, trusted voice identity, or automatic authorization from spoken content.
- Do not add recording, shared transcript, chat, accounts, room persistence, TURN, SFU, or server media relay.
