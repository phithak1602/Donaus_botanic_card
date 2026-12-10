// "เตรียมเกมก่อนเดิน" as a popup over the map (owner, 2026-12-08: the Preload page is gone; download in a popup
// and close it by itself when done). Same parts as the old page (design/screens/Preload.dc.html): progress bar,
// card images / games / 3D, why, "add to home screen". It closes itself ~0.7 s after the download finishes, unless
// the player opened the iPhone "add to home screen" steps; "ทีหลัง" closes it early (the download goes on).
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { IMG } from '@/assets/manifest';
import { GameImage } from '@/components/GameImage';
import { LANG_TAG, currentLang } from '@/i18n';
import { promptInstall, useInstallState } from '@/offline/installPrompt';
import { mb, startPreload, usePreloadProgress, type PartId, type PartState, type PreloadProgress } from '@/offline/preload';

const FONT = "Prompt, 'Noto Sans SC', sans-serif";
const DARK = '#0E2419';
const PARTS: { id: PartId; label: string }[] = [
  { id: 'cards', label: 'preload_cards' },
  { id: 'games', label: 'preload_games' },
  { id: '3d', label: 'preload_3d' },
];
const STATE: Record<PartState, { key: string; bg: string; mark: string }> = {
  done: { key: 'preload_done', bg: '#6FBF73', mark: '✓' },
  loading: { key: 'preload_loading', bg: '#E8C95A', mark: '…' },
  waiting: { key: 'preload_waiting', bg: '#E2DACB', mark: '' },
};
const CLOSE_AFTER_MS = 700;

export function PreloadPopup({ onClose, frozen }: { onClose: () => void; /** fixture / demo: the design's state, nothing downloads */ frozen?: PreloadProgress }) {
  const { t } = useTranslation();
  const live = usePreloadProgress();
  const p = frozen ?? live;
  const install = useInstallState();
  const [iosHint, setIosHint] = useState(false);
  const installed = install === 'installed';
  const showInstall = !!frozen || (install !== 'unavailable' && !installed);
  const pct = Math.round((p.done / Math.max(1, p.total)) * 100);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!frozen) startPreload();
    boxRef.current?.focus();
  }, [frozen]);
  useEffect(() => {
    if (!p.finished || iosHint) return;
    const id = setTimeout(onClose, CLOSE_AFTER_MS);
    return () => clearTimeout(id);
  }, [p.finished, iosHint, onClose]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  async function onInstall() {
    if (install === 'prompt') await promptInstall();
    else if (install === 'ios') setIosHint(true);
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="preload-title"
      lang={LANG_TAG[currentLang()]}
      style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, boxSizing: 'border-box', background: 'rgba(14, 36, 25, 0.6)', fontFamily: FONT }}
    >
      <div
        ref={boxRef}
        tabIndex={-1}
        style={{ outline: 'none', position: 'relative', overflow: 'hidden', width: '100%', maxWidth: 400, maxHeight: '100%', overflowY: 'auto', boxSizing: 'border-box', padding: '18px 16px 16px', borderRadius: 28, background: '#1B3B2B', color: '#F7F2E6', border: `3px solid ${DARK}`, boxShadow: `0 8px 0 ${DARK}`, display: 'flex', flexDirection: 'column', gap: 12, animation: 'pop .4s cubic-bezier(.3,1.6,.5,1) both' }}
      >
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10 }}>
          <GameImage src={IMG.mascot_pruk} alt="" style={{ height: 76, objectFit: 'contain', flexShrink: 0, animation: 'bob 2.4s ease-in-out infinite' }} />
          <h2 id="preload-title" style={{ margin: 0, fontWeight: 900, fontSize: 26, lineHeight: 1.15, textShadow: `0 3px 0 ${DARK}` }}>
            {t('preload_title')}
          </h2>
        </div>
        <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t('preload_title')} style={{ position: 'relative', height: 32, borderRadius: 999, background: DARK, border: `3px solid ${DARK}`, overflow: 'hidden' }}>
          <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pct}%`, borderRadius: 999, background: 'linear-gradient(90deg, #6FBF73, #E8C95A)', transition: 'width .3s' }} />
          <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 16, color: '#FFFDF8', textShadow: `0 2px 0 ${DARK}` }}>
            {p.estBytes > 0 ? t('preload_size_n', { done: mb(p.bytes), total: mb(p.estBytes) }) : `${pct}%`}
          </span>
        </div>
        <div role="list" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {PARTS.map((part) => {
            const st = STATE[p.parts[part.id]];
            return (
              <div key={part.id} role="listitem" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 16, background: '#FFFDF8', color: '#1B3B2B', border: `3px solid ${DARK}`, fontWeight: 800, fontSize: 17 }}>
                <span aria-hidden="true" style={{ width: 28, height: 28, flexShrink: 0, borderRadius: '50%', background: st.bg, border: `2px solid ${DARK}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 16 }}>
                  {st.mark}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>{t(part.label)}</span>
                <span style={{ fontSize: 16, color: '#55685C', whiteSpace: 'nowrap' }}>{t(st.key)}</span>
              </div>
            );
          })}
        </div>
        <p style={{ margin: 0, textAlign: 'center', fontWeight: 700, fontSize: 16, color: '#CFE0D2' }}>{t('preload_why')}</p>
        {showInstall ? (
          <button type="button" onClick={() => void onInstall()} style={{ minHeight: 52, borderRadius: 18, border: `3px solid ${DARK}`, background: '#FFFDF8', color: '#1B3B2B', fontFamily: FONT, fontWeight: 900, fontSize: 18 }}>
            {t('preload_install')}
          </button>
        ) : null}
        {iosHint ? (
          <p role="status" style={{ margin: 0, textAlign: 'center', fontWeight: 800, fontSize: 16, color: '#FFFDF8' }}>
            {t('preload_ios_hint')}
          </p>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          style={
            p.finished
              ? { minHeight: 56, borderRadius: 20, border: `3px solid ${DARK}`, boxShadow: `0 5px 0 ${DARK}`, background: '#2F7D4A', color: '#FFFFFF', fontFamily: FONT, fontWeight: 900, fontSize: 20 }
              : { minHeight: 48, border: 0, background: 'transparent', color: '#CFE0D2', fontFamily: FONT, fontWeight: 800, fontSize: 16, textDecoration: 'underline' }
          }
        >
          {t(p.finished ? 'preload_go' : 'preload_later')}
        </button>
      </div>
    </div>,
    document.body,
  );
}
