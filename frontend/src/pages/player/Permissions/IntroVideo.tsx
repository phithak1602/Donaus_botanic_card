import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { reducedMotion } from '@/app/prefs';
import { stalled } from './intro';
import { cream, creamA, forest, gold, goldDeep } from '@/theme/themeA';

const SRC = `${import.meta.env.BASE_URL}intro/intro.mp4`;
const POSTER = `${import.meta.env.BASE_URL}intro/intro-poster.webp`;
const INK = forest;
const STALL_MS = 8000;
const LOAD_MS = 8000;
const AMBIENT_MS = 160;
const BACKDROP = {
  position: 'absolute',
  inset: -40,
  width: 'calc(100% + 80px)',
  height: 'calc(100% + 80px)',
  filter: 'blur(24px) brightness(0.6)',
} as const;

type Phase = 'ready' | 'playing' | 'paused';

interface IntroVideoProps {
  onDone: () => void;
  autoPlay?: boolean;
}

export function IntroVideo({ onDone, autoPlay = false }: IntroVideoProps) {
  const { t } = useTranslation();
  const video = useRef<HTMLVideoElement>(null);
  const ambient = useRef<HTMLCanvasElement>(null);
  const [phase, setPhase] = useState<Phase>('ready');
  const [muted, setMuted] = useState(false);
  const lastTime = useRef(0);
  const lastMove = useRef(0);
  const finished = useRef(false);

  const finish = () => {
    if (finished.current) return;
    finished.current = true;
    video.current?.pause();
    onDone();
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  const start = () => {
    const el = video.current;
    if (!el) return;
    lastTime.current = el.currentTime;
    lastMove.current = Date.now();
    el.preload = 'auto';
    el.muted = false;
    setMuted(false);
    setPhase('playing');
    el.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      finishRef.current();
    });
  };

  const unmute = () => {
    const el = video.current;
    if (!el) return;
    el.muted = false;
    setMuted(false);
  };

  const autoStarted = useRef(false);
  useEffect(() => {
    const el = video.current;
    if (!autoPlay || !el || autoStarted.current) return;
    autoStarted.current = true;
    lastTime.current = el.currentTime;
    lastMove.current = Date.now();
    el.preload = 'auto';
    setPhase('playing');
    el.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      if (!(error instanceof DOMException && error.name === 'NotAllowedError')) return finishRef.current();
      el.muted = true;
      setMuted(true);
      el.play().catch(() => {
        el.muted = false;
        setMuted(false);
        setPhase('ready');
      });
    });
  }, [autoPlay]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const el = video.current;
      if (el && el.readyState < HTMLMediaElement.HAVE_METADATA) finishRef.current();
    }, LOAD_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (phase !== 'playing') return;
    lastMove.current = Date.now();
    const timer = setInterval(() => {
      const el = video.current;
      if (!el) return;
      if (document.hidden || el.currentTime !== lastTime.current) {
        lastTime.current = el.currentTime;
        lastMove.current = Date.now();
        return;
      }
      if (stalled(Date.now(), lastMove.current, STALL_MS, document.hidden)) finishRef.current();
    }, 500);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'playing' || reducedMotion()) return;
    const el = video.current;
    const canvas = ambient.current;
    const paint = canvas?.getContext('2d');
    if (!el || !canvas || !paint) return;
    paint.globalAlpha = 0.35;
    const timer = setInterval(() => {
      if (document.hidden || el.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      try {
        paint.drawImage(el, 0, 0, canvas.width, canvas.height);
        canvas.dataset.live = 'true';
      } catch {
        clearInterval(timer);
      }
    }, AMBIENT_MS);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finishRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const playIcon = (
    <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
    </svg>
  );

  return (
    <div
      role="region"
      aria-label={t('intro_aria')}
      data-testid="intro"
      data-phase={phase}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: forest, overflow: 'hidden' }}
    >
      <img src={POSTER} alt="" aria-hidden="true" style={{ ...BACKDROP, objectFit: 'cover' }} />
      <canvas ref={ambient} data-testid="intro-ambient" width={18} height={32} aria-hidden="true" style={BACKDROP} />
      <video
        ref={video}
        src={SRC}
        poster={POSTER}
        playsInline
        preload="metadata"
        disableRemotePlayback
        onEnded={() => finish()}
        onError={() => finish()}
        onPause={(e) => {
          if (!e.currentTarget.ended) setPhase((p) => (p === 'playing' ? 'paused' : p));
        }}
        onPlaying={() => setPhase('playing')}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }}
      />
      {phase === 'playing' && muted ? (
        <button
          type="button"
          data-testid="intro-unmute"
          onClick={unmute}
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 'calc(env(safe-area-inset-bottom) + 72px)',
            transform: 'translateX(-50%)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            minHeight: 56,
            boxSizing: 'border-box',
            padding: '8px 26px 8px 20px',
            borderRadius: 999,
            background: gold,
            color: INK,
            border: `3px solid ${cream}`,
            boxShadow: `0 5px 0 ${goldDeep}`,
            fontFamily: 'inherit',
            fontWeight: 900,
            fontSize: 20,
            lineHeight: 1.6,
            whiteSpace: 'nowrap',
          }}
        >
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />
          </svg>
          {t('intro_tap_for_sound')}
        </button>
      ) : null}
      {phase !== 'playing' ? (
        <button
          type="button"
          data-testid="intro-start"
          onClick={start}
          autoFocus
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            padding: '0 24px calc(env(safe-area-inset-bottom) + 72px)',
            background: 'transparent',
            border: 'none',
            fontFamily: 'inherit',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              minHeight: 56,
              boxSizing: 'border-box',
              padding: '8px 26px 8px 20px',
              borderRadius: 999,
              background: gold,
              color: INK,
              border: `3px solid ${cream}`,
              boxShadow: `0 5px 0 ${goldDeep}`,
              fontWeight: 900,
              fontSize: 20,
              lineHeight: 1.6,
            }}
          >
            {playIcon}
            {phase === 'paused' ? t('intro_tap_to_resume') : t('intro_tap_to_start')}
          </span>
        </button>
      ) : null}
      <button
        type="button"
        data-testid="intro-skip"
        onClick={() => finish()}
        style={{
          position: 'absolute',
          top: 'calc(env(safe-area-inset-top) + 14px)',
          right: 14,
          minWidth: 88,
          minHeight: 48,
          boxSizing: 'border-box',
          padding: '6px 18px',
          borderRadius: 999,
          background: creamA(0.92),
          color: INK,
          border: `3px solid ${gold}`,
          fontFamily: 'inherit',
          fontWeight: 800,
          fontSize: 18,
          lineHeight: 1.6,
        }}
      >
        {t('intro_skip')}
      </button>
    </div>
  );
}
