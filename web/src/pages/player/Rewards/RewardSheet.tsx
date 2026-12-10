// Reward details before redeeming (owner, 2026-12-09: "tap to see the details, read how to use it and when it
// expires, then confirm"). A bottom sheet: the full name (tiles cut it at 2 lines), cost vs usable GP, stock,
// how to use, the conditions that come from the redemption rules (QR life = rules.token_minutes from settings,
// GP held while the QR is valid, taken when the shop scans, back when it expires; 04 §8), a link to the shops,
// and the confirm button. Locked rewards open too, so the player sees how much GP is missing.
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { RewardItemView } from '@bcq/shared';
import { R } from '@/app/paths';
import { fmtNum } from '@/i18n';

const INK = '#1B3B2B';
const DARK = '#0E2419';
const ff = "Prompt, 'Noto Sans SC', sans-serif";

export interface RewardSheetProps {
  item: RewardItemView;
  name: string;
  look: { fill: string; icon: string };
  /** GP the player can use now */
  available: number;
  tokenMinutes: number;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}

const section: CSSProperties = { margin: 0, fontWeight: 900, fontSize: 17, color: INK };
const li: CSSProperties = { display: 'flex', gap: 10, alignItems: 'flex-start', fontWeight: 600, fontSize: 16, lineHeight: 1.45 };

function Bullet({ n }: { n?: number }) {
  if (!n) return <span aria-hidden="true" style={{ width: 8, height: 8, flexShrink: 0, margin: '9px 8px 0', borderRadius: '50%', background: '#2F7D4A' }} />;
  return (
    <span aria-hidden="true" style={{ width: 24, height: 24, flexShrink: 0, marginTop: 1, borderRadius: '50%', background: '#E8C95A', border: `2px solid ${INK}`, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 13 }}>
      {n}
    </span>
  );
}

function Row({ n, children }: { n?: number; children: ReactNode }) {
  return (
    <li style={li}>
      <Bullet n={n} />
      <span style={{ flex: 1, minWidth: 0 }}>{children}</span>
    </li>
  );
}

export function RewardSheet({ item, name, look, available, tokenMinutes, busy, error, onConfirm, onClose }: RewardSheetProps) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const out = item.stock != null && item.stock <= 0;
  const short = Math.max(0, item.cost_gp - available);
  const can = item.available && !out && short === 0;

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [onClose]);

  return (
    <div data-testid="reward-sheet-backdrop" onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(14, 36, 25, 0.55)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', animation: 'fade__RewardSheet .2s ease-out both' }}>
      <style>{'@keyframes fade__RewardSheet{from{opacity:0}to{opacity:1}}@keyframes up__RewardSheet{from{transform:translateY(40px);opacity:.4}to{transform:none;opacity:1}}'}</style>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="reward-sheet-name"
        tabIndex={-1}
        data-testid="reward-sheet"
        onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 480, maxHeight: '90dvh', overflowY: 'auto', boxSizing: 'border-box', background: '#F7F2E6', borderTop: `3px solid ${DARK}`, borderRadius: '28px 28px 0 0', padding: '10px 16px calc(16px + env(safe-area-inset-bottom))', fontFamily: ff, color: INK, display: 'flex', flexDirection: 'column', gap: 14, outline: 'none', animation: 'up__RewardSheet .25s ease-out both' }}
      >
        <span aria-hidden="true" style={{ alignSelf: 'center', width: 48, height: 5, borderRadius: 3, background: '#CFC6B4' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ flex: 1, fontWeight: 800, fontSize: 16, color: '#55685C' }}>{t('rewards_detail_title')}</span>
          <button type="button" onClick={onClose} aria-label={t('common_close')} style={{ width: 48, height: 48, flexShrink: 0, borderRadius: 16, border: `3px solid ${DARK}`, background: '#FFFDF8', boxShadow: `0 3px 0 ${DARK}`, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, color: INK, cursor: 'pointer' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14, background: '#FFFDF8', border: `3px solid ${INK}`, boxShadow: `0 4px 0 ${INK}`, borderRadius: 22, padding: 14 }}>
          <span aria-hidden="true" style={{ width: 72, height: 72, flexShrink: 0, borderRadius: '50%', background: item.image ? '#F7F2E6' : look.fill, border: `3px solid ${INK}`, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            {item.image ? (
              <img src={item.image} alt="" style={{ width: 56, height: 56, objectFit: 'contain' }} />
            ) : (
              <svg width="40" height="40" viewBox="0 0 24 24" fill="#FFFDF8" stroke={INK} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d={look.icon} />
              </svg>
            )}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="reward-sheet-name" style={{ margin: 0, fontWeight: 900, fontSize: 21, lineHeight: 1.3, overflowWrap: 'anywhere' }}>
              {name}
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 10px', marginTop: 4 }}>
              <span style={{ fontWeight: 900, fontSize: 22, color: '#2F7D4A' }}>{t('rewards_n_gp', { gp: fmtNum(item.cost_gp) })}</span>
              {item.stock != null ? <span style={{ fontWeight: 700, fontSize: 15, color: out ? '#B23A1F' : '#55685C' }}>{out ? t('rewards_detail_out') : t('rewards_detail_stock', { n: fmtNum(item.stock) })}</span> : null}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 44, padding: '0 14px', borderRadius: 16, background: short ? '#F6D5CB' : '#DCEFD3', border: `2px solid ${INK}`, fontWeight: 800, fontSize: 16 }}>
          <span>{t('rewards_detail_you_have', { gp: fmtNum(available) })}</span>
          {short ? <span style={{ color: '#9C2F17', fontWeight: 900 }}>{t('rewards_detail_need_more', { gp: fmtNum(short) })}</span> : null}
        </div>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h3 style={section}>{t('rewards_detail_how')}</h3>
          <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Row n={1}>{t('rewards_detail_step1')}</Row>
            <Row n={2}>{t('rewards_detail_step2')}</Row>
            <Row n={3}>{t('rewards_detail_step3')}</Row>
          </ol>
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 8, background: '#FFFDF8', border: `2px solid #D9D2C0`, borderRadius: 18, padding: 12 }}>
          <h3 style={section}>{t('rewards_detail_terms')}</h3>
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <Row>
              <b>{t('rewards_detail_term_expiry', { min: fmtNum(tokenMinutes) })}</b>
            </Row>
            <Row>{t('rewards_detail_term_once')}</Row>
            <Row>{t('rewards_detail_term_hold')}</Row>
          </ul>
          <Link to={R.ShopList} style={{ alignSelf: 'flex-start', minHeight: 44, display: 'inline-flex', alignItems: 'center', fontWeight: 800, fontSize: 16, color: '#2F7D4A' }}>
            {t('rewards_detail_where')} ›
          </Link>
        </section>

        {error ? (
          <p role="alert" style={{ margin: 0, textAlign: 'center', fontWeight: 800, fontSize: 16, color: '#C8553D' }}>
            {error}
          </p>
        ) : null}
        <button
          type="button"
          data-testid="reward-confirm"
          onClick={onConfirm}
          disabled={!can || busy}
          style={{ minHeight: 56, borderRadius: 18, border: `3px solid ${DARK}`, background: can ? '#E8C95A' : '#D9D2C0', boxShadow: `0 4px 0 ${DARK}`, color: INK, fontFamily: ff, fontWeight: 900, fontSize: 19, cursor: can ? 'pointer' : 'default', opacity: busy ? 0.7 : 1 }}
        >
          {out ? t('rewards_detail_out') : short ? t('rewards_detail_need_more', { gp: fmtNum(short) }) : t('rewards_detail_confirm', { gp: fmtNum(item.cost_gp) })}
        </button>
      </div>
    </div>
  );
}
