# Chrome Web Store Listing

This document contains the exact values to enter for Hear My Browser. The listing is written in English to match the extension manifest and user interface.

## Store listing

### Item summary

```text
Transcribe live tab audio with Chrome Web Speech, Gemini, or OpenAI for agents such as Codex through WebMCP.
```

### Description

```text
Turn live audio in the current Chrome tab into private, incremental transcript context for agents such as Codex through WebMCP.

Hear My Browser lets you listen to a video, lesson, webinar, or browser meeting, transcribe it with key-free Chrome Web Speech or your own Gemini/OpenAI API key, and make the live transcript available to Codex or another WebMCP-capable agent.

HOW IT WORKS

1. Open an HTTPS page with audio.
2. Click the Hear My Browser toolbar icon.
3. Choose Chrome Web Speech, or choose Gemini/OpenAI and add your own provider API key.
4. Select Save & start to begin capturing the current tab.
5. Read the transcript in the popup or let Codex or another WebMCP-capable agent retrieve new transcript segments.
6. Select Stop to release capture immediately.

THREE WEBMCP TOOLS

• start_browser_transcription starts the session for the current tab.
• get_browser_transcript returns incremental transcript segments with a cursor.
• stop_browser_transcription ends the session and releases captured media.

PRIVACY BY DESIGN

• Capture starts only after an explicit toolbar action.
• Audio streams directly from the extension to the transcription provider selected by the user; it never passes through a developer server.
• Raw audio is not recorded.
• There are no ads, analytics, telemetry, or remote logging.
• Provider settings and any Gemini or OpenAI API key are stored only in the local Chrome profile. Chrome Web Speech uses no provider credential.
• Transcript state uses Chrome session storage and does not survive a browser restart.
• The extension does not inspect page content or maintain browsing history.

REQUIREMENTS

• Chrome 150 or later with the current WebMCP testing capability enabled.
• No API key for Chrome Web Speech; a user-supplied key when Gemini or OpenAI is selected.
• An HTTPS page containing audible media.

Hear My Browser does not provide speaker diarization and does not fabricate speaker labels.
```

### Classification

- **Category:** Productivity
- **Language:** English
- **Mature content:** Off

## Image assets

- **Store icon:** upload `apps/extension/public/icons/icon-128.png`.
- **Screenshots:** upload at least one real product screenshot at exactly `1280x800` or `640x400`, as a JPEG or 24-bit PNG without alpha. Show the Hear My Browser popup over a tab with audio; include one ready/settings state and, if possible, one active transcript state. Do not use the existing `400x600` popup-only captures directly because Chrome Web Store will reject their dimensions.
- **Small promo tile (440x280):** leave blank unless a purpose-built tile is created.
- **Marquee promo tile (1400x560):** leave blank unless a purpose-built tile is created.
- **YouTube promotional video:** leave blank.

## Other store fields

- **Official URL:** None.
- **Homepage URL:** leave blank until this repository has a public HTTPS URL.
- **Support URL:** leave blank until this repository has a public issue tracker or support page.
- **Item support services:** leave at the default setting.

Once the repository is public, use its repository root as the homepage and its issue tracker as the support URL.

## Privacy practices

### Single purpose description

```text
Hear My Browser captures audio only from the tab the user explicitly starts, transcribes it through the user's selected Chrome Web Speech, Gemini, or OpenAI provider, and exposes the resulting live transcript to Codex and other WebMCP-capable agents on that same tab.
```

### Permission justifications

**`storage`**

```text
Stores the user's selected provider, provider API key, language hint, transcript style, and optional vocabulary in chrome.storage.local so the user does not need to reconfigure every session. Stores transcript and session state in chrome.storage.session so the popup, background worker, offscreen document, and same-tab WebMCP tools share one live session. Transcript state does not survive a browser restart.
```

**`tabCapture`**

```text
Captures audio from the active tab selected by the user so it can be transcribed. Capture starts only after the user clicks the extension toolbar action and chooses Start or Save & start. The extension does not capture microphone, camera, or other tabs, and stopping the session releases the captured media tracks immediately.
```

**`offscreen`**

```text
Runs the user-initiated tab-audio stream and live transcription session after the popup closes. The offscreen document restores the captured tab's audible playback, processes audio for the selected transcription provider, receives transcript results, and is closed when transcription stops or fails.
```

**Host access (`https://*/*`, `http://localhost/*`, and `http://127.0.0.1/*`)**

```text
Registers the extension's three WebMCP transcription tools on supported HTTPS pages and local development pages so Codex or another WebMCP-capable agent can start, read, and stop the transcription session belonging to that tab. The content scripts only bridge those validated commands to the extension; they do not inspect page content, read form values, monitor user activity, or send page data elsewhere.
```

### Remote code

Select:

```text
No, I am not using remote code.
```

All executable JavaScript and the audio worklet are packaged in the extension. Gemini and OpenAI connections exchange audio, configuration, and transcript data; Chrome Web Speech is browser-managed. None downloads executable extension code.

### Data usage disclosures

Select only these data types:

- **Authentication information** — when Gemini or OpenAI is selected, the user-supplied API key is stored locally and sent to that provider. Chrome Web Speech requires no authentication information.
- **Personal communications** — a user may explicitly transcribe audio from an online meeting or conversation.
- **Website content** — captured tab audio, resulting transcript text, and the active tab title.

Do not select personally identifiable information, health information, financial and payment information, location, web history, or user activity. The extension does not collect those as separate data categories or use them for those purposes.

Check all three required certifications:

- User data is not sold or transferred to third parties outside approved use cases.
- User data is not used or transferred for purposes unrelated to the extension's single purpose.
- User data is not used or transferred to determine creditworthiness or for lending purposes.

### Privacy policy URL

Publish this repository first, then enter the public HTTPS URL that renders `docs/PRIVACY.md`. A local file path is not valid. For a public GitHub repository, the URL will have this form:

```text
https://github.com/<OWNER>/<REPOSITORY>/blob/main/docs/PRIVACY.md
```

This working tree currently has no configured Git remote, so there is no truthful public URL to enter yet.

## Reviewer testing instructions

```text
Prerequisites: Chrome 150 or later with chrome://flags/#enable-webmcp-testing enabled and an HTTPS page with audible media. Chrome Web Speech needs no API key; Gemini and OpenAI require a valid tester-supplied key.

1. Open the HTTPS media page and click the Hear My Browser toolbar icon.
2. Open settings, choose Chrome Web Speech, and select Save & start. Gemini or OpenAI can instead be tested with the tester's provider API key.
3. Confirm that the popup shows a LIVE state and that transcript text appears while the tab plays audio.
4. On a WebMCP-capable page, confirm that start_browser_transcription, get_browser_transcript, and stop_browser_transcription are registered.
5. From Codex or another WebMCP-capable agent, call get_browser_transcript and confirm that it returns incremental segments and a cursor.
6. Select Stop and confirm that capture ends and the LIVE badge disappears.

The extension does not include or provide a shared API key. Chrome Web Speech requires none. A Gemini or OpenAI key entered by the tester is stored only in that Chrome profile and can be removed with Forget key.
```
