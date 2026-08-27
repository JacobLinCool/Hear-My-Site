import type {
  ClientMessage,
  PeerIdentity,
  ServerMessage,
  SignalKind,
} from './protocol';

const ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];

export interface MeetingControllerEvents {
  onConnected(self: PeerIdentity, peers: PeerIdentity[]): void;
  onPeerJoined(peer: PeerIdentity): void;
  onPeerLeft(peerId: string): void;
  onRemoteStream(peerId: string, stream: MediaStream): void;
  onError(code: string, message: string): void;
}

interface PeerConnectionState {
  connection: RTCPeerConnection;
  stream: MediaStream;
  pendingIce: RTCIceCandidateInit[];
}

export class MeetingController {
  readonly #localStream: MediaStream;
  readonly #events: MeetingControllerEvents;
  readonly #connections = new Map<string, PeerConnectionState>();
  #socket: WebSocket | null = null;
  #self: PeerIdentity | null = null;
  #closing = false;

  constructor(localStream: MediaStream, events: MeetingControllerEvents) {
    this.#localStream = localStream;
    this.#events = events;
  }

  connect(args: {
    roomCode: string;
    action: 'create' | 'join';
    displayName: string;
    peerId: string;
  }): Promise<void> {
    if (this.#socket) throw new Error('MeetingController is already connected.');
    const endpoint = new URL(`/api/rooms/${args.roomCode}/connect`, window.location.href);
    endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:';
    endpoint.searchParams.set('action', args.action);
    endpoint.searchParams.set('name', args.displayName);
    endpoint.searchParams.set('peerId', args.peerId);

    return new Promise((resolve, reject) => {
      const socket = new WebSocket(endpoint);
      this.#socket = socket;
      let welcomed = false;
      socket.addEventListener('message', (event) => {
        void this.#receive(event.data).then((didWelcome) => {
          if (!welcomed && didWelcome) {
            welcomed = true;
            resolve();
          }
        });
      });
      socket.addEventListener('error', () => {
        if (!welcomed) reject(new Error('The signaling connection could not be established.'));
        this.#events.onError('SIGNALING_ERROR', 'The signaling connection encountered an error.');
      });
      socket.addEventListener('close', (event) => {
        if (!welcomed) reject(new Error('The room is unavailable, full, or no longer active.'));
        if (!this.#closing) {
          this.#events.onError(
            'SIGNALING_CLOSED',
            event.reason || 'The signaling connection closed unexpectedly.',
          );
        }
      });
    });
  }

  close(): void {
    if (this.#closing) return;
    this.#closing = true;
    for (const state of this.#connections.values()) state.connection.close();
    this.#connections.clear();
    this.#socket?.close(1000, 'Left meeting');
    this.#socket = null;
  }

  async #receive(raw: unknown): Promise<boolean> {
    if (typeof raw !== 'string') return false;
    let message: ServerMessage;
    try {
      message = JSON.parse(raw) as ServerMessage;
    } catch {
      this.#events.onError('INVALID_SERVER_MESSAGE', 'The signaling server returned invalid data.');
      return false;
    }

    switch (message.type) {
      case 'welcome':
        this.#self = message.self;
        this.#events.onConnected(message.self, message.peers);
        for (const peer of message.peers) {
          this.#ensurePeer(peer.peerId);
          if (this.#isOfferer(peer.peerId)) await this.#createOffer(peer.peerId);
        }
        return true;
      case 'peer-joined':
        this.#events.onPeerJoined(message.peer);
        this.#ensurePeer(message.peer.peerId);
        if (this.#isOfferer(message.peer.peerId)) await this.#createOffer(message.peer.peerId);
        return false;
      case 'peer-left':
        this.#dropPeer(message.peerId);
        return false;
      case 'signal':
        await this.#handleSignal(message.from, message.kind, message.payload);
        return false;
      case 'error':
        this.#events.onError(message.code, message.message);
        return false;
    }
  }

  #ensurePeer(peerId: string): PeerConnectionState {
    const existing = this.#connections.get(peerId);
    if (existing) return existing;
    const connection = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const state: PeerConnectionState = {
      connection,
      stream: new MediaStream(),
      pendingIce: [],
    };
    this.#connections.set(peerId, state);
    for (const track of this.#localStream.getTracks()) connection.addTrack(track, this.#localStream);
    connection.addEventListener('icecandidate', (event) => {
      if (event.candidate) this.#sendSignal(peerId, 'ice', event.candidate.toJSON());
    });
    connection.addEventListener('track', (event) => {
      const [stream] = event.streams;
      if (stream) {
        state.stream = stream;
      } else if (!state.stream.getTracks().some((track) => track.id === event.track.id)) {
        state.stream.addTrack(event.track);
      }
      this.#events.onRemoteStream(peerId, state.stream);
    });
    connection.addEventListener('connectionstatechange', () => {
      if (connection.connectionState === 'failed') {
        this.#events.onError('PEER_CONNECTION_FAILED', 'A participant media connection failed.');
      }
    });
    return state;
  }

  async #createOffer(peerId: string): Promise<void> {
    const { connection } = this.#ensurePeer(peerId);
    const offer = await connection.createOffer();
    await connection.setLocalDescription(offer);
    this.#sendSignal(peerId, 'offer', offer);
  }

  async #handleSignal(
    peerId: string,
    kind: SignalKind,
    payload: RTCSessionDescriptionInit | RTCIceCandidateInit,
  ): Promise<void> {
    const state = this.#ensurePeer(peerId);
    try {
      if (kind === 'offer') {
        await state.connection.setRemoteDescription(payload as RTCSessionDescriptionInit);
        await this.#flushIce(state);
        const answer = await state.connection.createAnswer();
        await state.connection.setLocalDescription(answer);
        this.#sendSignal(peerId, 'answer', answer);
        return;
      }
      if (kind === 'answer') {
        await state.connection.setRemoteDescription(payload as RTCSessionDescriptionInit);
        await this.#flushIce(state);
        return;
      }
      const candidate = payload as RTCIceCandidateInit;
      if (state.connection.remoteDescription) {
        await state.connection.addIceCandidate(candidate);
      } else {
        state.pendingIce.push(candidate);
      }
    } catch {
      this.#events.onError('INVALID_NEGOTIATION', 'A peer sent an unusable WebRTC negotiation message.');
    }
  }

  async #flushIce(state: PeerConnectionState): Promise<void> {
    for (const candidate of state.pendingIce.splice(0)) {
      await state.connection.addIceCandidate(candidate);
    }
  }

  #sendSignal(
    target: string,
    kind: SignalKind,
    payload: RTCSessionDescriptionInit | RTCIceCandidateInit,
  ): void {
    const message: ClientMessage = { type: 'signal', target, kind, payload };
    if (this.#socket?.readyState === WebSocket.OPEN) this.#socket.send(JSON.stringify(message));
  }

  #dropPeer(peerId: string): void {
    const state = this.#connections.get(peerId);
    state?.connection.close();
    this.#connections.delete(peerId);
    this.#events.onPeerLeft(peerId);
  }

  #isOfferer(peerId: string): boolean {
    return Boolean(this.#self && this.#self.peerId.localeCompare(peerId) < 0);
  }
}

export function createPeerId(): string {
  return crypto.randomUUID().replaceAll('-', '');
}

export function createRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}
