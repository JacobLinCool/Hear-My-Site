import { defineConfig } from 'wxt';

export default defineConfig({
  vite: () => ({
    build: {
      modulePreload: false,
    },
  }),
  manifestVersion: 3,
  manifest: {
    name: 'Hear My Browser',
    short_name: 'Hear My Browser',
    description:
      'Transcribe live tab audio with Chrome Web Speech, Gemini, or OpenAI for agents such as Codex through WebMCP.',
    minimum_chrome_version: '150',
    permissions: ['storage', 'tabCapture', 'offscreen'],
    host_permissions: [
      'https://*/*',
      'http://localhost/*',
      'http://127.0.0.1/*',
    ],
    action: {
      default_title: 'Open Hear My Browser',
      default_icon: {
        16: 'icons/icon-16.png',
        32: 'icons/icon-32.png',
        48: 'icons/icon-48.png',
        128: 'icons/icon-128.png',
      },
    },
    icons: {
      16: 'icons/icon-16.png',
      32: 'icons/icon-32.png',
      48: 'icons/icon-48.png',
      128: 'icons/icon-128.png',
    },
    content_security_policy: {
      extension_pages:
        "script-src 'self'; object-src 'self'; connect-src 'self' wss://generativelanguage.googleapis.com https://api.openai.com",
    },
  },
  webExt: {
    disabled: true,
  },
});
