import {
  DEFAULT_OPTIONS,
  createInitialState as createCoreInitialState,
  isRecord,
  type CommandResult,
  type Credential,
  type StartTranscriptionInput,
  type TranscriptQuery,
  type TranscriptQueryResult,
  type TranscriptState as CoreTranscriptState,
  type TranscriptionMode,
  type TranscriptionOptions,
  type TranscriptionProvider,
  type TranscriptionStatus,
} from 'hear-my-site/adapter';

export { DEFAULT_OPTIONS, isRecord } from 'hear-my-site/adapter';
export type {
  CommandResult,
  Credential,
  StartTranscriptionInput,
  TranscriptQuery,
  TranscriptQueryResult,
  TranscriptionMode,
  TranscriptionOptions,
  TranscriptionProvider,
  TranscriptionStatus,
} from 'hear-my-site/adapter';

export const OFFSCREEN_DOCUMENT_PATH = '/offscreen.html' as const;
export const MESSAGE_CHANNEL = 'hear-my-browser/v1' as const;

export interface StoredSettings extends TranscriptionOptions {
  apiKey: string;
}

export interface TranscriptState extends CoreTranscriptState {
  tabId: number | null;
  tabTitle: string | null;
}

export interface StartOffscreenPayload {
  streamId: string;
  credential?: Credential;
  tabId: number;
  tabTitle: string | null;
  options: TranscriptionOptions;
}

export type ExtensionCommand =
  | {
      channel: typeof MESSAGE_CHANNEL;
      target: 'background';
      command: 'start';
      input?: StartTranscriptionInput;
      tabId?: number;
      streamId?: string;
    }
  | {
      channel: typeof MESSAGE_CHANNEL;
      target: 'background';
      command: 'get';
      input?: TranscriptQuery;
    }
  | {
      channel: typeof MESSAGE_CHANNEL;
      target: 'background';
      command: 'stop';
    };

export type OffscreenCommand =
  | {
      channel: typeof MESSAGE_CHANNEL;
      target: 'offscreen';
      command: 'start';
      payload: StartOffscreenPayload;
    }
  | {
      channel: typeof MESSAGE_CHANNEL;
      target: 'offscreen';
      command: 'get';
      input?: TranscriptQuery;
    }
  | {
      channel: typeof MESSAGE_CHANNEL;
      target: 'offscreen';
      command: 'stop';
    };

export interface StateUpdateMessage {
  channel: typeof MESSAGE_CHANNEL;
  target: 'background';
  event: 'state-update';
  state: TranscriptState;
}

export interface PublicStateUpdateMessage {
  channel: typeof MESSAGE_CHANNEL;
  target: 'clients';
  event: 'state-update';
  state: TranscriptState;
}

export function createInitialState(): TranscriptState {
  return { ...createCoreInitialState(), tabId: null, tabTitle: null };
}

export function isExtensionCommand(value: unknown): value is ExtensionCommand {
  return (
    isRecord(value) &&
    value.channel === MESSAGE_CHANNEL &&
    value.target === 'background' &&
    (value.command === 'start' || value.command === 'get' || value.command === 'stop')
  );
}

export function isOffscreenCommand(value: unknown): value is OffscreenCommand {
  return (
    isRecord(value) &&
    value.channel === MESSAGE_CHANNEL &&
    value.target === 'offscreen' &&
    (value.command === 'start' || value.command === 'get' || value.command === 'stop')
  );
}

export function isStateUpdateMessage(value: unknown): value is StateUpdateMessage {
  return (
    isRecord(value) &&
    value.channel === MESSAGE_CHANNEL &&
    value.target === 'background' &&
    value.event === 'state-update' &&
    isRecord(value.state)
  );
}
