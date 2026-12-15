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
import { buttonGreen, cream, forest, forestA, gold, goldRim, goldRimInner, lime, lineOnCream, mutedOnCream, primaryButton, secondaryButton } from '@/theme/themeA';
import { mb, startPreload, usePreloadProgress, type PartId, type PartState, type PreloadProgress } from '@/offline/preload';

const FONT = "Prompt, 'Noto Sans SC', sans-serif";
const PARTS: { id: PartId; label: string }[] = [
  { id: 'cards', label: 'preload_cards' },
  { id: 'games', label: 'preload_games' },
  { id: '3d', label: 'preload_3d' },
];
const STATE: Record<PartState, { key: string; bg: string; mark: string }> = {
  done: { key: 'preload_done', bg: lime, mark: '✓' },
  loading: { key: 'preload_loading', bg: gold, mark: '…' },
  waiting: { key: 'preload_waiting', bg: lineOnCream, mark: '' },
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
      style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, boxSizing: 'border-box', background: forestA(0.6), fontFamily: FONT }}
    >
      <div
        ref={boxRef}
        tabIndex={-1}
        style={{ ...goldRim(28), outline: 'none', position: 'relative', width: '100%', maxWidth: 400, maxHeight: '100%', display: 'flex', animation: 'pop .4s cubic-bezier(.3,1.6,.5,1) both' }}
      >
        <div style={{ ...goldRimInner(28), flex: 1, minWidth: 0, overflowY: 'auto', boxSizing: 'border-box', padding: '18px 16px 16px', background: cream, color: forest, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10 }}>
            <GameImage src={IMG.mascot_pruk} alt="" style={{ height: 76, objectFit: 'contain', flexShrink: 0, animation: 'bob 2.4s ease-in-out infinite' }} />
            <h2 id="preload-title" style={{ margin: 0, fontWeight: 800, fontSize: 26, lineHeight: 1.3 }}>
              {t('preload_title')}
            </h2>
          </div>
          <div>
            <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={t('preload_title')} style={{ height: 18, borderRadius: 999, background: lineOnCream, overflow: 'hidden', position: 'relative' }}>
              <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pct}%`, borderRadius: 999, background: `linear-gradient(90deg, ${buttonGreen}, ${gold})`, transition: 'width .3s' }} />
            </div>
            <div style={{ marginTop: 6, textAlign: 'center', fontWeight: 800, fontSize: 16, lineHeight: 1.6, color: mutedOnCream, fontVariantNumeric: 'tabular-nums' }}>
              {p.estBytes > 0 ? t('preload_size_n', { done: mb(p.bytes), total: mb(p.estBytes) }) : `${pct}%`}
            </div>
          </div>
          <div role="list" style={{ display: 'flex', flexDirection: 'column' }}>
            {PARTS.map((part, idx) => {
              const st = STATE[p.parts[part.id]];
              return (
                <div key={part.id} role="listitem" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 4px', borderTop: idx === 0 ? 0 : `2px solid ${lineOnCream}`, color: forest, fontWeight: 800, fontSize: 17, lineHeight: 1.6 }}>
                  <span aria-hidden="true" style={{ width: 28, height: 28, flexShrink: 0, borderRadius: '50%', background: st.bg, color: forest, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 16 }}>
                    {st.mark}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>{t(part.label)}</span>
                  <span style={{ fontSize: 16, color: mutedOnCream, whiteSpace: 'nowrap' }}>{t(st.key)}</span>
                </div>
              );
            })}
          </div>
          <p style={{ margin: 0, textAlign: 'center', fontWeight: 700, fontSize: 16, lineHeight: 1.6, color: mutedOnCream }}>{t('preload_why')}</p>
          {showInstall ? (
            <button type="button" onClick={() => void onInstall()} style={{ ...secondaryButton, height: 'auto', minHeight: 52, fontFamily: FONT, fontSize: 18, cursor: 'pointer' }}>
              {t('preload_install')}
            </button>
          ) : null}
          {iosHint ? (
            <p role="status" style={{ margin: 0, textAlign: 'center', fontWeight: 800, fontSize: 16, lineHeight: 1.6, color: forest }}>
              {t('preload_ios_hint')}
            </p>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            style={
              p.finished
                ? { ...primaryButton, height: 'auto', minHeight: 60, fontFamily: FONT, fontSize: 20, cursor: 'pointer' }
                : { minHeight: 60, border: 0, background: 'transparent', color: mutedOnCream, fontFamily: FONT, fontWeight: 800, fontSize: 16, textDecoration: 'underline', cursor: 'pointer' }
            }
          >
            {t(p.finished ? 'preload_go' : 'preload_later')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
