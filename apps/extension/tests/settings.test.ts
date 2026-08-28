import { describe, expect, it } from 'vitest';

import { parseStoredSettings, resolveTranscriptionOptions, validateCredential } from '../src/settings';
import { DEFAULT_OPTIONS } from '../src/contracts';

describe('settings', () => {
  it('defaults to verbatim transcription', () => {
    expect(DEFAULT_OPTIONS.mode).toBe('VERBATIM');
    expect(parseStoredSettings(undefined).mode).toBe('VERBATIM');
  });

  it('parses persisted values without trusting malformed data', () => {
    expect(
      parseStoredSettings({
        apiKey: '  test-key-abcdefghijklmnopqrstuvwxyz  ',
        provider: 'openai',
        languageCode: 'cmn-Hant-TW',
        mode: 'VERBATIM',
        customVocabulary: ['WebMCP', 'WebMCP', 123, ' Gemini '],
      }),
    ).toEqual({
      apiKey: 'test-key-abcdefghijklmnopqrstuvwxyz',
      provider: 'openai',
      languageCode: 'cmn-Hant-TW',
      mode: 'VERBATIM',
      customVocabulary: ['WebMCP', 'Gemini'],
    });
  });

  it('keeps Web Speech settings without requiring an API key', () => {
    expect(parseStoredSettings({
      provider: 'web-speech',
      apiKey: '',
      languageCode: 'en-US',
      mode: 'SMART',
      customVocabulary: ['WebMCP'],
    })).toEqual({
      provider: 'web-speech',
      apiKey: '',
      languageCode: 'en-US',
      mode: 'SMART',
      customVocabulary: ['WebMCP'],
    });
  });

  it('strictly validates tool-provided overrides', () => {
    const settings = parseStoredSettings({
      apiKey: 'test-key-abcdefghijklmnopqrstuvwxyz',
      provider: 'gemini',
      languageCode: '',
      mode: 'SMART',
      customVocabulary: [],
    });
    expect(() => resolveTranscriptionOptions(settings, { languageCode: 'not a code!' })).toThrow(
      /BCP-47/u,
    );
    expect(() => resolveTranscriptionOptions(settings, { mode: 'INVALID' as 'SMART' })).toThrow(
      /SMART or VERBATIM/u,
    );
  });

  it('rejects missing API keys', () => {
    expect(() => validateCredential('gemini', 'short')).toThrow(/valid Gemini API key/u);
    expect(() => validateCredential('openai', 'short')).toThrow(/valid OpenAI API key/u);
    expect(validateCredential('openai', 'openai-key-abcdefghijklmnopqrstuvwxyz')).toEqual({
      type: 'api-key',
      value: 'openai-key-abcdefghijklmnopqrstuvwxyz',
    });
  });
});
