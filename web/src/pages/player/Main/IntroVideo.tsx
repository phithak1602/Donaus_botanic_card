import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { markIntroSeen, stalled } from './intro';

const SRC = `${import.meta.env.BASE_URL}intro/intro.mp4`;
const POSTER = `${import.meta.env.BASE_URL}intro/intro-poster.webp`;
const INK = '#1B3B2B';
const STALL_MS = 8000;
const LOAD_MS = 5000;

type Phase = 'ready' | 'playing' | 'paused';

interface IntroVideoProps {
  onDone: () => void;
}

export function IntroVideo({ onDone }: IntroVideoProps) {
  const { t } = useTranslation();
  const video = useRef<HTMLVideoElement>(null);
  const [phase, setPhase] = useState<Phase>('ready');
  const lastTime = useRef(0);
  const lastMove = useRef(0);
  const finished = useRef(false);

  const finish = (seen: boolean) => {
    if (finished.current) return;
    finished.current = true;
    video.current?.pause();
    if (seen) markIntroSeen();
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
    setPhase('playing');
    el.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      finishRef.current(false);
    });
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      const el = video.current;
      if (el && el.readyState < HTMLMediaElement.HAVE_METADATA) finishRef.current(false);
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
      if (stalled(Date.now(), lastMove.current, STALL_MS, document.hidden)) finishRef.current(false);
    }, 500);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finishRef.current(true);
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
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: '#0E2419', overflow: 'hidden' }}
    >
      <img
        src={POSTER}
        alt=""
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: -40,
          width: 'calc(100% + 80px)',
          height: 'calc(100% + 80px)',
          objectFit: 'cover',
          filter: 'blur(24px) brightness(0.6)',
        }}
      />
      <video
        ref={video}
        src={SRC}
        poster={POSTER}
        playsInline
        preload="metadata"
        disableRemotePlayback
        onEnded={() => finish(true)}
        onError={() => finish(false)}
        onPause={(e) => {
          if (!e.currentTarget.ended) setPhase((p) => (p === 'playing' ? 'paused' : p));
        }}
        onPlaying={() => setPhase('playing')}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }}
      />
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
              background: '#E8C95A',
              color: INK,
              border: `3px solid ${INK}`,
              boxShadow: `0 5px 0 ${INK}`,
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
        onClick={() => finish(true)}
        style={{
          position: 'absolute',
          top: 'calc(env(safe-area-inset-top) + 14px)',
          right: 14,
          minWidth: 88,
          minHeight: 48,
          boxSizing: 'border-box',
          padding: '6px 18px',
          borderRadius: 999,
          background: 'rgba(255, 253, 248, 0.92)',
          color: INK,
          border: `3px solid ${INK}`,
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
