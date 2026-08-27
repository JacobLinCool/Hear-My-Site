import {
  AlertCircle,
  ArrowRight,
  Camera,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import {
  createHearMySite,
  HearMySiteError,
  type Credential,
  type HearMySite,
  type TranscriptError,
  type TranscriptionStatus,
} from 'hear-my-site';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Brand,
  LiveCaptions,
  MeetingControls,
  PeerTile,
  PreviewControls,
  RoomHeader,
  VideoTile,
} from './components';
import { MEETING_TOOL_NAMES, MEETING_WEBMCP } from './agent-tools';
import { createPeerId, createRoomCode, MeetingController } from './meeting-controller';
import { normalizeDisplayName, ROOM_CODE_PATTERN, type PeerIdentity } from './protocol';

type AppPhase = 'checking' | 'unsupported' | 'lobby' | 'connecting' | 'room' | 'leaving';

interface RemoteAudioSource {
  sourceId: string;
  trackId: string;
}

interface WebMcpFailure {
  code: string;
  message: string;
}

interface WebMcpState {
  status: TranscriptionStatus;
  error: TranscriptError | null;
  finalCaption: string;
  interimCaption: string;
}

interface HearInitialization {
  showChecking: boolean;
  nextPhase: 'lobby' | null;
}

export function App(): ReactNode {
  const [phase, setPhase] = useState<AppPhase>('checking');
  const [displayName, setDisplayName] = useState('');
  const [roomInput, setRoomInput] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [peers, setPeers] = useState<Record<string, PeerIdentity>>({});
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [micEnabled, setMicEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [webMcp, setWebMcp] = useState<WebMcpState>({
    status: 'idle',
    error: null,
    finalCaption: '',
    interimCaption: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [webMcpFailure, setWebMcpFailure] = useState<WebMcpFailure | null>(null);
  const hearRef = useRef<HearMySite | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localSourceIdRef = useRef<string | null>(null);
  const remoteSourcesRef = useRef(new Map<string, RemoteAudioSource>());
  const controllerRef = useRef<MeetingController | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const generationRef = useRef(0);

  const initializeHear = useCallback(async (configuration: HearInitialization): Promise<boolean> => {
    const generation = ++generationRef.current;
    if (configuration.showChecking) setPhase('checking');
    setWebMcpFailure(null);
    try {
      const previousHear = hearRef.current;
      if (previousHear) {
        hearRef.current = null;
        unsubscribeRef.current?.();
        unsubscribeRef.current = null;
        await previousHear.destroy();
        if (generation !== generationRef.current) return false;
      }
      const factory = __HEAR_MY_SITE_E2E__
        ? (await import('./e2e-hear')).createE2eHearMySite
        : createHearMySite;
      const hear = await factory({
        credential: requestDemoCredential,
        options: { provider: 'gemini' },
        webMcp: MEETING_WEBMCP,
      });
      if (generation !== generationRef.current) {
        await hear.destroy();
        return false;
      }
      hearRef.current = hear;
      const localAudio = localStreamRef.current?.getAudioTracks()[0];
      localSourceIdRef.current = localAudio?.readyState === 'live'
        ? hear.addAudioSource(localAudio)
        : null;
      unsubscribeRef.current = hear.subscribe((state) => {
        const finalCaption = clipCaption(state.segments.at(-1)?.text ?? '');
        const interimCaption = clipCaption(state.interim);
        setWebMcp((current) => {
          if (
            current.status === state.status &&
            current.error?.occurredAt === state.error?.occurredAt &&
            current.finalCaption === finalCaption &&
            current.interimCaption === interimCaption
          ) {
            return current;
          }
          return { status: state.status, error: state.error, finalCaption, interimCaption };
        });
      });
      if (configuration.nextPhase) setPhase(configuration.nextPhase);
      return true;
    } catch (cause) {
      const failure = describeWebMcpFailure(cause);
      console.error(`[Hear My Site] ${failure.code}: ${failure.message}`, cause);
      if (generation === generationRef.current) {
        setWebMcpFailure(failure);
        setPhase('unsupported');
      }
      return false;
    }
  }, []);

  useEffect(() => {
    void initializeHear({
      showChecking: true,
      nextPhase: 'lobby',
    });
    return () => {
      generationRef.current += 1;
      const hear = hearRef.current;
      const stream = localStreamRef.current;
      const controller = controllerRef.current;
      if (hear) {
        void hear.stop().then(() => hear.destroy()).finally(() => {
          controller?.close();
          for (const track of stream?.getTracks() ?? []) track.stop();
        });
      } else {
        controller?.close();
        for (const track of stream?.getTracks() ?? []) track.stop();
      }
    };
  }, [initializeHear]);

  useEffect(() => {
    const onUnload = (): void => {
      const hear = hearRef.current;
      const finish = (): void => {
        controllerRef.current?.close();
        for (const track of localStreamRef.current?.getTracks() ?? []) track.stop();
      };
      if (hear) void hear.stop().then(() => hear.destroy()).finally(finish);
      else finish();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);

  const prepareMedia = useCallback(async (): Promise<MediaStream> => {
    if (localStreamRef.current) return localStreamRef.current;
    setError(null);
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    for (const track of stream.getAudioTracks()) track.enabled = micEnabled;
    for (const track of stream.getVideoTracks()) track.enabled = cameraEnabled;
    localStreamRef.current = stream;
    setLocalStream(stream);
    const audio = stream.getAudioTracks()[0];
    if (audio && hearRef.current) localSourceIdRef.current = hearRef.current.addAudioSource(audio);
    return stream;
  }, [cameraEnabled, micEnabled]);

  const enterRoom = useCallback(async (action: 'create' | 'join'): Promise<void> => {
    const name = normalizeDisplayName(displayName);
    if (!name) {
      setError('Enter a display name between 1 and 40 characters.');
      return;
    }
    const code = action === 'create' ? createRoomCode() : roomInput.trim().toUpperCase();
    if (!ROOM_CODE_PATTERN.test(code)) {
      setError('Room codes contain exactly six uppercase letters or numbers.');
      return;
    }
    setError(null);
    setPhase('connecting');
    try {
      const configured = await initializeHear({
        showChecking: false,
        nextPhase: null,
      });
      if (!configured) return;
      const stream = await prepareMedia();
      const controller = new MeetingController(stream, {
        onConnected: (_self, initialPeers) => {
          setPeers(Object.fromEntries(initialPeers.map((peer) => [peer.peerId, peer])));
        },
        onPeerJoined: (peer) => setPeers((current) => ({ ...current, [peer.peerId]: peer })),
        onPeerLeft: (peerId) => {
          const audioSource = remoteSourcesRef.current.get(peerId);
          if (audioSource) hearRef.current?.removeAudioSource(audioSource.sourceId);
          remoteSourcesRef.current.delete(peerId);
          setPeers((current) => omitKey(current, peerId));
          setRemoteStreams((current) => omitKey(current, peerId));
        },
        onRemoteStream: (peerId, stream) => {
          setRemoteStreams((current) => ({ ...current, [peerId]: stream }));
          const audio = stream.getAudioTracks()[0];
          const existing = remoteSourcesRef.current.get(peerId);
          if (!audio || existing?.trackId === audio.id || !hearRef.current) return;
          if (existing) hearRef.current.removeAudioSource(existing.sourceId);
          remoteSourcesRef.current.set(peerId, {
            sourceId: hearRef.current.addAudioSource(audio),
            trackId: audio.id,
          });
        },
        onError: (_code, message) => setError(message),
      });
      controllerRef.current = controller;
      await controller.connect({ roomCode: code, action, displayName: name, peerId: createPeerId() });
      setRoomCode(code);
      setPhase('room');
    } catch (cause) {
      controllerRef.current?.close();
      controllerRef.current = null;
      setError(cause instanceof Error ? cause.message : 'Unable to enter the room.');
      setPhase('lobby');
    }
  }, [displayName, initializeHear, prepareMedia, roomInput]);

  const leaveMeeting = useCallback(async (): Promise<void> => {
    if (phase === 'leaving') return;
    setPhase('leaving');
    setError(null);
    const hear = hearRef.current;
    if (hear) {
      await hear.stop();
      await hear.destroy();
    }
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
    hearRef.current = null;
    controllerRef.current?.close();
    controllerRef.current = null;
    for (const track of localStreamRef.current?.getTracks() ?? []) track.stop();
    localStreamRef.current = null;
    localSourceIdRef.current = null;
    remoteSourcesRef.current.clear();
    setLocalStream(null);
    setPeers({});
    setRemoteStreams({});
    setWebMcp({ status: 'idle', error: null, finalCaption: '', interimCaption: '' });
    setRoomCode('');
    await initializeHear({
      showChecking: false,
      nextPhase: 'lobby',
    });
  }, [initializeHear, phase]);

  const toggleMic = (): void => {
    const next = !micEnabled;
    for (const track of localStream?.getAudioTracks() ?? []) track.enabled = next;
    setMicEnabled(next);
  };

  const toggleCamera = (): void => {
    const next = !cameraEnabled;
    for (const track of localStream?.getVideoTracks() ?? []) track.enabled = next;
    setCameraEnabled(next);
  };

  if (phase === 'checking') return <CheckingSurface />;
  if (phase === 'unsupported') {
    return (
      <UnsupportedSurface
        failure={webMcpFailure}
        onRetry={() => void initializeHear({
          showChecking: true,
          nextPhase: 'lobby',
        })}
      />
    );
  }
  if (phase === 'room' || phase === 'leaving') {
    return (
      <MeetingSurface
        roomCode={roomCode}
        displayName={normalizeDisplayName(displayName) ?? 'You'}
        localStream={localStream}
        peers={peers}
        remoteStreams={remoteStreams}
        micEnabled={micEnabled}
        cameraEnabled={cameraEnabled}
        webMcp={webMcp}
        error={error}
        leaving={phase === 'leaving'}
        onToggleMic={toggleMic}
        onToggleCamera={toggleCamera}
        onCopy={() => void navigator.clipboard.writeText(roomCode)}
        onLeave={() => void leaveMeeting()}
      />
    );
  }
  return (
    <LobbySurface
      displayName={displayName}
      roomCode={roomInput}
      localStream={localStream}
      micEnabled={micEnabled}
      cameraEnabled={cameraEnabled}
      connecting={phase === 'connecting'}
      error={error}
      onDisplayNameChange={setDisplayName}
      onRoomCodeChange={(value) => setRoomInput(value.toUpperCase().slice(0, 6))}
      onPreview={() => void prepareMedia().catch(() => setError('Camera and microphone access is required.'))}
      onToggleMic={toggleMic}
      onToggleCamera={toggleCamera}
      onCreate={() => void enterRoom('create')}
      onJoin={() => void enterRoom('join')}
    />
  );
}

function CheckingSurface(): ReactNode {
  return (
    <main className="centered-surface">
      <Brand />
      <LoaderCircle className="spinner" size={26} />
      <p>Checking WebMCP capability…</p>
    </main>
  );
}

function UnsupportedSurface(props: {
  failure: WebMcpFailure | null;
  onRetry(): void;
}): ReactNode {
  const unavailable = !props.failure || props.failure.code === 'WEBMCP_UNAVAILABLE';
  return (
    <main className="unsupported-surface">
      <div className="unsupported-card">
        <Brand />
        <div className="unsupported-card__icon"><LockKeyhole size={26} /></div>
        <h1>{unavailable ? 'This meeting needs WebMCP.' : 'WebMCP could not register.'}</h1>
        {unavailable ? (
          <p>Hear My Site exposes live transcription through WebMCP using <code>document.modelContext</code>. Enable WebMCP testing in a supported Chrome build, then reload.</p>
        ) : (
          <p>The browser exposes <code>document.modelContext</code>, but rejected one or more tools. <code>{props.failure?.code}</code>: {props.failure?.message}</p>
        )}
        <button className="primary-button" type="button" onClick={props.onRetry}><RefreshCw size={17} /> Check again</button>
      </div>
    </main>
  );
}

function LobbySurface(props: {
  displayName: string;
  roomCode: string;
  localStream: MediaStream | null;
  micEnabled: boolean;
  cameraEnabled: boolean;
  connecting: boolean;
  error: string | null;
  onDisplayNameChange(value: string): void;
  onRoomCodeChange(value: string): void;
  onPreview(): void;
  onToggleMic(): void;
  onToggleCamera(): void;
  onCreate(): void;
  onJoin(): void;
}): ReactNode {
  return (
    <main className="lobby-shell">
      <header className="lobby-header"><Brand /></header>
      <section className="lobby-hero">
        <div className="lobby-copy">
          <h1>Meet with WebMCP.</h1>
          <p>Start a browser meeting. WebMCP can join when you ask.</p>
          <div className="trust-row"><LockKeyhole size={16} /><span>Audio goes directly to Gemini. Transcripts stay in this page.</span></div>
        </div>
        <div className="lobby-panel">
          <div className="preview-frame">
            {props.localStream ? (
              <VideoTile name={props.displayName || 'You'} stream={props.localStream} muted={!props.micEnabled} cameraOff={!props.cameraEnabled} local />
            ) : (
              <button className="preview-prompt" type="button" onClick={props.onPreview}><Camera size={23} /><strong>Start preview</strong><span>Allow camera and microphone access.</span></button>
            )}
            <PreviewControls
              micEnabled={props.micEnabled}
              cameraEnabled={props.cameraEnabled}
              onToggleMic={props.onToggleMic}
              onToggleCamera={props.onToggleCamera}
            />
          </div>
          <label className="field-label">Display name<input value={props.displayName} maxLength={40} autoComplete="name" placeholder="How others will see you" onChange={(event) => props.onDisplayNameChange(event.target.value)} /></label>
          <button className="primary-button primary-button--large" type="button" disabled={props.connecting} onClick={props.onCreate}>{props.connecting ? <LoaderCircle className="spinner" size={18} /> : <Sparkles size={18} />} Create a room</button>
          <div className="or-divider"><span>or join with a code</span></div>
          <div className="join-row"><input className="code-input" aria-label="Room code" value={props.roomCode} placeholder="ABC123" inputMode="text" onChange={(event) => props.onRoomCodeChange(event.target.value)} /><button className="secondary-button" type="button" disabled={props.connecting} onClick={props.onJoin}>Join <ArrowRight size={17} /></button></div>
          {props.error && <ErrorNotice message={props.error} />}
        </div>
      </section>
      <footer className="lobby-footer"><span>WebMCP tools</span><code>{MEETING_TOOL_NAMES.join}</code><code>{MEETING_TOOL_NAMES.follow}</code><code>{MEETING_TOOL_NAMES.leave}</code></footer>
    </main>
  );
}

function MeetingSurface(props: {
  roomCode: string;
  displayName: string;
  localStream: MediaStream | null;
  peers: Record<string, PeerIdentity>;
  remoteStreams: Record<string, MediaStream>;
  micEnabled: boolean;
  cameraEnabled: boolean;
  webMcp: WebMcpState;
  error: string | null;
  leaving: boolean;
  onToggleMic(): void;
  onToggleCamera(): void;
  onCopy(): void;
  onLeave(): void;
}): ReactNode {
  const peers = Object.values(props.peers);
  return (
    <main className="meeting-shell">
      <RoomHeader
        roomCode={props.roomCode}
        people={peers.length + 1}
        webMcpStatus={props.webMcp.status}
        onCopy={props.onCopy}
        onLeave={props.onLeave}
      />
      <section className="meeting-stage">
        <div className="video-grid-wrap">
          <div className={`video-grid video-grid--${Math.min(peers.length + 1, 5)}`}>
            <VideoTile
              name={props.displayName}
              stream={props.localStream}
              muted={!props.micEnabled}
              cameraOff={
                !props.cameraEnabled ||
                !props.localStream?.getVideoTracks().some((track) => track.readyState === 'live')
              }
              local
            />
            {peers.map((peer) => <PeerTile key={peer.peerId} peer={peer} stream={props.remoteStreams[peer.peerId] ?? null} />)}
          </div>
          <LiveCaptions
            active={props.webMcp.status === 'transcribing'}
            finalText={props.webMcp.finalCaption}
            interimText={props.webMcp.interimCaption}
          />
        </div>
        {(props.error || props.webMcp.error) && (
          <ErrorNotice message={props.error ?? props.webMcp.error?.message ?? 'WebMCP encountered an error.'} />
        )}
        <MeetingControls micEnabled={props.micEnabled} cameraEnabled={props.cameraEnabled} onToggleMic={props.onToggleMic} onToggleCamera={props.onToggleCamera} />
        <p className="stage-caption"><LockKeyhole size={13} /> Full-mesh media · public STUN · no server recording</p>
      </section>
      {props.leaving && <div className="leaving-overlay"><LoaderCircle className="spinner" size={24} /><span>Releasing local resources…</span></div>}
    </main>
  );
}

function ErrorNotice({ message }: { message: string }): ReactNode {
  return <div className="error-notice" role="alert"><AlertCircle size={16} /><span>{message}</span></div>;
}

function omitKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record };
  delete next[key];
  return next;
}

function describeWebMcpFailure(cause: unknown): WebMcpFailure {
  if (cause instanceof HearMySiteError) return { code: cause.code, message: cause.message };
  return {
    code: 'WEBMCP_INITIALIZATION_FAILED',
    message: cause instanceof Error ? cause.message : 'WebMCP initialization failed.',
  };
}

async function requestDemoCredential(): Promise<Credential> {
  const response = await fetch('/api/transcription-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
    cache: 'no-store',
    credentials: 'same-origin',
  });
  if (!response.ok) throw new Error('The meeting could not obtain temporary WebMCP access.');
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object' || typeof (payload as { token?: unknown }).token !== 'string') {
    throw new Error('The meeting received an invalid temporary access response.');
  }
  const token = (payload as { token: string }).token.trim();
  if (!token) throw new Error('The meeting received an empty temporary access token.');
  return { type: 'ephemeral-token', value: token };
}

function clipCaption(text: string): string {
  const normalized = text.replace(/\s+/gu, ' ').trim();
  if (normalized.length <= 280) return normalized;
  return `…${normalized.slice(-279).trimStart()}`;
}
