# Hear My Browser Privacy Policy

Effective date: August 29, 2026

Hear My Browser transcribes audio from a browser tab only after the user explicitly starts a session from the extension popup. This policy describes the Chrome extension named **Hear My Browser**. It does not cover unrelated websites or services.

## Data the extension handles

Hear My Browser handles only the data needed to provide live transcription:

- **Provider credential and preferences:** the selected transcription provider, language hint, transcript style, optional vocabulary, and—only for Gemini or OpenAI—the user-supplied API key.
- **Captured tab audio:** audio from the active tab selected by the user.
- **Transcript and session state:** interim and final transcript text, the captured tab title, session identifiers, timestamps, status, and errors needed to operate the current session.

Depending on the tab selected by the user, captured audio and transcript text may contain website content or personal communications. The extension does not inspect the page DOM, keep a browsing history, monitor clicks or keystrokes, or collect location, health, or financial data as separate data categories.

## How data is used

The extension uses this data only to:

1. capture audio from the tab the user explicitly selects;
2. send that audio and the configured transcription options to the user-selected transcription provider;
3. receive and display the resulting live transcript; and
4. expose incremental transcript results through the three Hear My Browser WebMCP tools on the same tab.

The extension does not use data for advertising, analytics, profiling, credit decisions, or any purpose unrelated to live transcription.

## Where data is sent

Hear My Browser has no developer-operated server. Data is sent only to the transcription provider selected by the user:

- **Google Gemini:** the API key, captured audio, and transcription configuration are sent directly to Google Gemini at `generativelanguage.googleapis.com`.
- **OpenAI:** the API key, captured audio, and transcription configuration are sent directly to OpenAI at `api.openai.com`.
- **Chrome Web Speech:** captured audio is passed to Chrome's speech recognition implementation without an API key. Chrome determines whether recognition is performed locally or by a browser-managed remote service.

The selected provider returns transcript results directly to the extension. Use of each provider is also governed by that provider's terms and privacy policy.

No user data is sold. No user data is transferred to third parties except the selected transcription provider for the user-requested transcription purpose, or when required by law.

## Local storage and retention

- The selected provider, language hint, transcript style, and optional vocabulary are stored in `chrome.storage.local` in the user's Chrome profile. A Gemini or OpenAI API key is stored there until the user chooses **Forget key**, clears the extension's storage, switches to Chrome Web Speech, or uninstalls the extension. Chrome Web Speech stores no provider credential.
- Transcript text and session state are stored in `chrome.storage.session`. They do not survive a browser restart and are removed when the extension is uninstalled.
- Raw audio is streamed for live transcription and is not recorded or stored by the extension.
- Stopping a session immediately releases the tab-capture tracks and closes the live provider connection. The completed transcript remains in session storage until the browser session ends.

## Permissions

- **`storage`:** stores the user's provider settings and API key locally, and keeps transcript state in browser session storage.
- **`tabCapture`:** captures audio from the active tab only after an explicit user gesture in the extension popup.
- **`offscreen`:** keeps tab audio playback and the active transcription session running after the popup closes.
- **Host access on HTTPS pages and localhost:** registers the extension's three WebMCP tools in supported pages. The content scripts do not read or modify the page's content.

All executable extension code is packaged with the extension. Hear My Browser does not download or execute remote code.

## Security and user control

Credentials are never bundled with the extension, written to logs, returned through WebMCP tools, or sent to the developer. A page can read or stop only the transcription session owned by that tab. The user can stop capture at any time from the extension popup and can remove a stored Gemini or OpenAI key with **Forget key**.

## Changes to this policy

If the extension's data practices change, this policy will be updated before the changed behavior is released. The effective date at the top of this document identifies the current version.

## Contact

Questions or privacy requests can be submitted through the support link on the Hear My Browser Chrome Web Store listing.
