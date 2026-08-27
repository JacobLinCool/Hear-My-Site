export const MAX_PARTICIPANTS = 5;
export const MAX_SIGNAL_FRAME_BYTES = 65_536;
export const ROOM_CODE_PATTERN = /^[A-Z0-9]{6}$/u;
export const PEER_ID_PATTERN = /^[a-zA-Z0-9_-]{12,64}$/u;

export interface PeerIdentity {
  peerId: string;
  name: string;
  isHost: boolean;
}

export type SignalKind = 'offer' | 'answer' | 'ice';

export interface ClientSignalMessage {
  type: 'signal';
  target: string;
  kind: SignalKind;
  payload: RTCSessionDescriptionInit | RTCIceCandidateInit;
}

export type ClientMessage = ClientSignalMessage;

export type ServerMessage =
  | { type: 'welcome'; self: PeerIdentity; peers: PeerIdentity[] }
  | { type: 'peer-joined'; peer: PeerIdentity }
  | { type: 'peer-left'; peerId: string }
  | {
      type: 'signal';
      from: string;
      kind: SignalKind;
      payload: RTCSessionDescriptionInit | RTCIceCandidateInit;
    }
  | { type: 'error'; code: string; message: string };

export function normalizeDisplayName(value: string): string | null {
  const normalized = value.trim().replace(/\s+/gu, ' ');
  if (normalized.length < 1 || normalized.length > 40) return null;
  if (/\p{Cc}/u.test(normalized)) return null;
  return normalized;
}

export function parseClientMessage(value: unknown): ClientMessage | null {
  if (!isRecord(value) || value['type'] !== 'signal') return null;
  const target = value['target'];
  const kind = value['kind'];
  const payload = value['payload'];
  if (typeof target !== 'string' || !PEER_ID_PATTERN.test(target)) return null;
  if (kind !== 'offer' && kind !== 'answer' && kind !== 'ice') return null;
  if (!isRecord(payload)) return null;
  if (kind === 'offer' || kind === 'answer') {
    if (payload['type'] !== kind || typeof payload['sdp'] !== 'string') return null;
    if (payload['sdp'].length > MAX_SIGNAL_FRAME_BYTES - 512) return null;
  } else {
    const candidate = payload['candidate'];
    if (candidate !== undefined && typeof candidate !== 'string') return null;
  }
  return { type: 'signal', target, kind, payload } as ClientSignalMessage;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
