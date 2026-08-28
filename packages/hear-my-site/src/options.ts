import {
  DEFAULT_OPTIONS,
  type StartTranscriptionInput,
  type TranscriptionMode,
  type TranscriptionOptions,
  type TranscriptionProvider,
} from './contracts';
import { HearMySiteError } from './errors';

const LANGUAGE_CODE_PATTERN = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/u;
const MAX_VOCABULARY_ITEMS = 100;
const MAX_VOCABULARY_ITEM_LENGTH = 100;

export function normalizeOptions(
  options: Partial<TranscriptionOptions> | undefined,
): TranscriptionOptions {
  return resolveOptions(DEFAULT_OPTIONS, options);
}

export function resolveOptions(
  base: TranscriptionOptions,
  overrides: StartTranscriptionInput | undefined,
): TranscriptionOptions {
  const input = overrides ?? {};
  return {
    provider:
      input.provider === undefined
        ? normalizeProvider(base.provider)
        : normalizeProvider(input.provider),
    languageCode:
      input.languageCode === undefined
        ? normalizeLanguageCode(base.languageCode)
        : normalizeLanguageCode(input.languageCode),
    mode: input.mode === undefined ? normalizeMode(base.mode) : normalizeMode(input.mode),
    customVocabulary:
      input.customVocabulary === undefined
        ? normalizeVocabulary(base.customVocabulary)
        : normalizeVocabulary(input.customVocabulary),
  };
}

function normalizeProvider(value: unknown): TranscriptionProvider {
  if (value === 'gemini' || value === 'openai' || value === 'web-speech') return value;
  throw new HearMySiteError(
    'INVALID_TRANSCRIPTION_PROVIDER',
    'provider must be gemini, openai, or web-speech.',
  );
}

function normalizeLanguageCode(value: unknown): string {
  if (typeof value !== 'string') {
    throw new HearMySiteError(
      'INVALID_LANGUAGE_CODE',
      'languageCode must be a BCP-47 language code or an empty string for automatic detection.',
    );
  }
  const normalized = value.trim();
  if (!normalized) return '';
  if (!LANGUAGE_CODE_PATTERN.test(normalized)) {
    throw new HearMySiteError(
      'INVALID_LANGUAGE_CODE',
      'languageCode must be a valid BCP-47 value such as en-US or cmn-Hant-TW.',
    );
  }
  return normalized;
}

function normalizeMode(value: unknown): TranscriptionMode {
  if (value === 'SMART' || value === 'VERBATIM') return value;
  throw new HearMySiteError(
    'INVALID_TRANSCRIPTION_MODE',
    'mode must be SMART or VERBATIM.',
  );
}

function normalizeVocabulary(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new HearMySiteError(
      'INVALID_CUSTOM_VOCABULARY',
      'customVocabulary must be an array of strings.',
    );
  }
  if (value.length > MAX_VOCABULARY_ITEMS) {
    throw new HearMySiteError(
      'INVALID_CUSTOM_VOCABULARY',
      `customVocabulary may contain at most ${MAX_VOCABULARY_ITEMS} items.`,
    );
  }

  const normalized = [...new Set(value.map((item) => item.trim()))].filter(Boolean);
  if (normalized.some((item) => item.length > MAX_VOCABULARY_ITEM_LENGTH)) {
    throw new HearMySiteError(
      'INVALID_CUSTOM_VOCABULARY',
      `Each custom vocabulary item must be ${MAX_VOCABULARY_ITEM_LENGTH} characters or fewer.`,
    );
  }
  return normalized;
}
