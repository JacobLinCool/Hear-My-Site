import {
  Camera,
  CameraOff,
  Check,
  Copy,
  Headphones,
  Mic,
  MicOff,
  PhoneOff,
  Users,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { TranscriptionStatus } from 'hear-my-site';
import type { PeerIdentity } from './protocol';
import { observeVoiceActivity } from './voice-activity';

export function Brand({ compact = false }: { compact?: boolean }): ReactNode {
  return (
    <div className={`brand ${compact ? 'brand--compact' : ''}`}>
      <span className="brand__signal" aria-hidden="true">
        {[4, 8, 13, 18, 13, 8, 4].map((height, index) => (
          <i key={`${height}-${index}`} style={{ height }} />
        ))}
      </span>
      <span>Hear My Site</span>
    </div>
  );
}

export function VideoTile({
  name,
  stream,
  muted,
  cameraOff,
  local = false,
}: {
  name: string;
  stream: MediaStream | null;
  muted: boolean;
  cameraOff: boolean;
  local?: boolean;
}): ReactNode {
  const video = useRef<HTMLVideoElement>(null);
  const tile = useRef<HTMLElement>(null);
  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);
  useVoiceActivity(stream, tile);
  const initial = name.trim().charAt(0).toUpperCase() || '?';
  return (
    <article ref={tile} className="video-tile-shell" data-testid={local ? 'local-tile' : 'remote-tile'}>
      <div className="video-tile">
        <video ref={video} autoPlay playsInline muted={local} hidden={cameraOff || !stream} />
        {(cameraOff || !stream) && <div className="video-tile__avatar" aria-hidden="true">{initial}</div>}
        <div className="video-tile__shade" />
        <div className="video-tile__meta">
          <span>{name}{local ? ' · You' : ''}</span>
          {muted && <MicOff size={14} aria-label="Microphone muted" />}
        </div>
      </div>
    </article>
  );
}

export function RoomHeader({
  roomCode,
  people,
  webMcpStatus,
  onCopy,
  onLeave,
}: {
  roomCode: string;
  people: number;
  webMcpStatus: TranscriptionStatus;
  onCopy(): void;
  onLeave(): void;
}): ReactNode {
  const [copied, setCopied] = useState(false);
  const copy = (): void => {
    onCopy();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1_600);
  };
  return (
    <header className="room-header">
      <Brand compact />
      <div className="room-header__identity">
        <span className="data-label">Room</span>
        <strong className="room-code">{roomCode}</strong>
      </div>
      <div
        className={`webmcp-status is-${webMcpStatus}`}
        role="status"
        aria-live="polite"
        title={webMcpStatusDescription(webMcpStatus)}
      >
        <Headphones size={14} />
        <i className="webmcp-status__dot" aria-hidden="true" />
        <span>{webMcpStatusLabel(webMcpStatus)}</span>
      </div>
      <div className="room-header__spacer" />
      <span className="people-count"><Users size={15} /> {people}/5</span>
      <button className="icon-button icon-button--wide" type="button" onClick={copy} aria-label="Copy room code">
        {copied ? <Check size={17} /> : <Copy size={17} />}<span>{copied ? 'Copied' : 'Copy code'}</span>
      </button>
      <button className="icon-button icon-button--danger icon-button--leave" type="button" onClick={onLeave} aria-label="Leave meeting">
        <PhoneOff size={17} /><span>Leave</span>
      </button>
    </header>
  );
}

export function LiveCaptions({
  active,
  finalText,
  interimText,
}: {
  active: boolean;
  finalText: string;
  interimText: string;
}): ReactNode {
  if (!active) return null;
  const hasText = Boolean(finalText || interimText);
  return (
    <div
      className={`live-captions ${hasText ? '' : 'is-waiting'}`}
      aria-live="polite"
      aria-atomic="true"
      data-testid="live-captions"
    >
      <span className="visually-hidden">Live captions: </span>
      {hasText ? (
        <span>
          {finalText && <span className="live-captions__final">{finalText}</span>}
          {finalText && interimText && ' '}
          {interimText && <span className="live-captions__interim">{interimText}</span>}
        </span>
      ) : (
        <span>Listening for speech…</span>
      )}
    </div>
  );
}

export function PreviewControls({
  micEnabled,
  cameraEnabled,
  onToggleMic,
  onToggleCamera,
}: {
  micEnabled: boolean;
  cameraEnabled: boolean;
  onToggleMic(): void;
  onToggleCamera(): void;
}): ReactNode {
  return (
    <nav className="preview-controls" aria-label="Preview controls">
      <button
        className={`preview-toggle ${micEnabled ? '' : 'is-off'}`}
        type="button"
        onClick={onToggleMic}
        aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
        aria-pressed={!micEnabled}
      >
        {micEnabled ? <Mic size={18} /> : <MicOff size={18} />}
      </button>
      <button
        className={`preview-toggle ${cameraEnabled ? '' : 'is-off'}`}
        type="button"
        onClick={onToggleCamera}
        aria-label={cameraEnabled ? 'Turn camera off' : 'Turn camera on'}
        aria-pressed={!cameraEnabled}
      >
        {cameraEnabled ? <Camera size={18} /> : <CameraOff size={18} />}
      </button>
    </nav>
  );
}

export function MeetingControls({
  micEnabled,
  cameraEnabled,
  onToggleMic,
  onToggleCamera,
}: {
  micEnabled: boolean;
  cameraEnabled: boolean;
  onToggleMic(): void;
  onToggleCamera(): void;
}): ReactNode {
  return (
    <nav className="meeting-controls" aria-label="Meeting controls">
      <button className={`transport-button ${micEnabled ? '' : 'is-off'}`} type="button" onClick={onToggleMic} aria-pressed={!micEnabled}>
        {micEnabled ? <Mic size={20} /> : <MicOff size={20} />}<span>{micEnabled ? 'Mute' : 'Unmute'}</span>
      </button>
      <button className={`transport-button ${cameraEnabled ? '' : 'is-off'}`} type="button" onClick={onToggleCamera} aria-pressed={!cameraEnabled}>
        {cameraEnabled ? <Camera size={20} /> : <CameraOff size={20} />}<span>{cameraEnabled ? 'Camera off' : 'Camera on'}</span>
      </button>
    </nav>
  );
}

export function PeerTile({ peer, stream }: { peer: PeerIdentity; stream: MediaStream | null }): ReactNode {
  const audioTrack = stream?.getAudioTracks()[0];
  const videoTrack = stream?.getVideoTracks()[0];
  return (
    <VideoTile
      name={peer.name}
      stream={stream}
      muted={Boolean(audioTrack && !audioTrack.enabled)}
      cameraOff={!videoTrack || videoTrack.readyState !== 'live'}
    />
  );
}

function webMcpStatusLabel(status: TranscriptionStatus): string {
  switch (status) {
    case 'starting': return 'WebMCP joining…';
    case 'transcribing': return 'WebMCP joined';
    case 'stopping': return 'WebMCP leaving…';
    case 'error': return 'WebMCP failed';
    case 'stopped':
    case 'idle':
    default: return 'WebMCP not joined';
  }
}

function webMcpStatusDescription(status: TranscriptionStatus): string {
  switch (status) {
    case 'starting': return 'WebMCP is joining the meeting.';
    case 'transcribing': return 'WebMCP has joined the meeting and is listening.';
    case 'stopping': return 'WebMCP is leaving the meeting.';
    case 'error': return 'WebMCP could not join or stopped unexpectedly.';
    case 'stopped':
    case 'idle':
    default: return 'WebMCP has not joined the meeting.';
  }
}

function useVoiceActivity(stream: MediaStream | null, tile: React.RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const element = tile.current;
    if (!element || !stream) return;
    let visible = true;
    let monitoredTrack: MediaStreamTrack | null = null;
    let stopMonitoring: (() => void) | null = null;
    let speaking = false;
    let renderedLevel = -1;

    const renderLevel = (level: number): void => {
      const nextSpeaking = speaking ? level >= 0.035 : level >= 0.085;
      if (Math.abs(level - renderedLevel) < 0.012 && nextSpeaking === speaking) return;
      speaking = nextSpeaking;
      renderedLevel = level;
      element.classList.toggle('is-speaking', speaking);
      element.style.setProperty('--voice-ring-inner', `${(1.5 + level * 2.5).toFixed(2)}px`);
      element.style.setProperty('--voice-ring-outer', `${(3.5 + level * 6.5).toFixed(2)}px`);
      element.style.setProperty('--voice-ring-alpha', (0.42 + level * 0.5).toFixed(3));
      element.style.setProperty('--voice-wave-alpha', (0.08 + level * 0.22).toFixed(3));
    };

    const reconcile = (): void => {
      const audioTrack = stream.getAudioTracks().find((track) => track.readyState === 'live') ?? null;
      const shouldMonitor = visible && !document.hidden && Boolean(audioTrack);
      if (shouldMonitor && audioTrack === monitoredTrack && stopMonitoring) return;
      stopMonitoring?.();
      stopMonitoring = null;
      monitoredTrack = null;
      if (!shouldMonitor || !audioTrack) {
        renderLevel(0);
        return;
      }
      monitoredTrack = audioTrack;
      stopMonitoring = observeVoiceActivity(audioTrack, renderLevel);
    };

    const visibilityObserver = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      reconcile();
    });
    const onVisibilityChange = (): void => reconcile();
    stream.addEventListener('addtrack', reconcile);
    stream.addEventListener('removetrack', reconcile);
    document.addEventListener('visibilitychange', onVisibilityChange);
    visibilityObserver.observe(element);
    reconcile();

    return () => {
      visibilityObserver.disconnect();
      stream.removeEventListener('addtrack', reconcile);
      stream.removeEventListener('removetrack', reconcile);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      stopMonitoring?.();
      element.classList.remove('is-speaking');
    };
  }, [stream, tile]);
}
