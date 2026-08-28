import {
  DEFAULT_OPTIONS,
  type StartTranscriptionInput,
  type StoredSettings,
  type Credential,
  type TranscriptionMode,
  type TranscriptionOptions,
  type TranscriptionProvider,
  isRecord,
} from './contracts';
import { HearMySiteError } from 'hear-my-site';
import { resolveOptions } from 'hear-my-site/adapter';

export const SETTINGS_STORAGE_KEY = 'settings';
export const STATE_STORAGE_KEY = 'transcriptState';

const LANGUAGE_CODE_PATTERN = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/u;
const MAX_VOCABULARY_ITEMS = 100;
const MAX_VOCABULARY_ITEM_LENGTH = 100;

export function parseStoredSettings(value: unknown): StoredSettings {
  if (!isRecord(value)) {
    return { apiKey: '', ...DEFAULT_OPTIONS, customVocabulary: [] };
  }

  return {
    apiKey: typeof value.apiKey === 'string' ? value.apiKey.trim() : '',
    provider: normalizeProvider(value.provider),
    languageCode: normalizeLanguageCode(value.languageCode),
    mode: normalizeMode(value.mode),
    customVocabulary: normalizeVocabulary(value.customVocabulary),
  };
}

export function resolveTranscriptionOptions(
  settings: StoredSettings,
  input: StartTranscriptionInput = {},
): TranscriptionOptions {
  try {
    return resolveOptions(settings, input);
  } catch (error) {
    if (error instanceof HearMySiteError) {
      throw new SettingsValidationError(error.code, error.message);
    }
    throw error;
  }
}

export function validateCredential(
  provider: Exclude<TranscriptionProvider, 'web-speech'>,
  value: string,
): Credential {
  const normalized = value.trim();
  if (normalized.length < 20) {
    throw new SettingsValidationError(
      'INVALID_CREDENTIAL',
      `Enter a valid ${provider === 'gemini' ? 'Gemini' : 'OpenAI'} API key before starting transcription.`,
    );
  }
  return { type: 'api-key', value: normalized };
}

export class SettingsValidationError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'SettingsValidationError';
    this.code = code;
  }
}

function normalizeLanguageCode(value: unknown): string {
  if (typeof value !== 'string') {
    return '';
  }

  const normalized = value.trim();
  if (!normalized) return '';
  if (!LANGUAGE_CODE_PATTERN.test(normalized)) {
    return '';
  }
  return normalized;
}

function normalizeProvider(value: unknown): TranscriptionProvider {
  if (value === 'openai' || value === 'web-speech') return value;
  return 'gemini';
}

function normalizeMode(value: unknown): TranscriptionMode {
  if (value === 'SMART' || value === 'VERBATIM') return value;
  return DEFAULT_OPTIONS.mode;
}

function normalizeVocabulary(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const normalized = [...new Set(value.map((item) => (typeof item === 'string' ? item.trim() : '')))]
    .filter(Boolean)
    .slice(0, MAX_VOCABULARY_ITEMS);

  return normalized.map((item) => item.slice(0, MAX_VOCABULARY_ITEM_LENGTH));
}
