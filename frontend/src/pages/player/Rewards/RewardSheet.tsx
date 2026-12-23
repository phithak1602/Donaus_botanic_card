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
import KeepWords from '@/components/KeepWords';
import { fmtNum } from '@/i18n';
import {
  buttonGreen,
  cream,
  forest,
  forestA,
  gold,
  goldDeep,
  goldPill,
  goldRim,
  goldRimInner,
  iconTile,
  leaf,
  lineOnCream,
  mutedOnCream,
  primaryButton,
  purple,
  saleRed,
} from '@/theme/themeA';

const INK = forest;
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

const section: CSSProperties = { margin: 0, fontWeight: 800, fontSize: 17, color: INK };
const divider: CSSProperties = {
  height: 0,
  margin: 0,
  border: 0,
  borderTop: `1px solid ${lineOnCream}`,
  flexShrink: 0,
};
const li: CSSProperties = {
  display: 'flex',
  gap: 10,
  alignItems: 'flex-start',
  fontWeight: 500,
  fontSize: 16,
  lineHeight: 1.45,
};

function Bullet({ n }: { n?: number }) {
  if (!n)
    return (
      <span
        aria-hidden="true"
        style={{
          width: 8,
          height: 8,
          flexShrink: 0,
          margin: '9px 8px 0',
          borderRadius: '50%',
          background: buttonGreen,
        }}
      />
    );
  return (
    <span
      aria-hidden="true"
      style={{
        width: 24,
        height: 24,
        flexShrink: 0,
        marginTop: 1,
        borderRadius: '50%',
        background: gold,
        color: INK,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 800,
        fontSize: 14,
      }}
    >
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

export function RewardSheet({
  item,
  name,
  look,
  available,
  tokenMinutes,
  busy,
  error,
  onConfirm,
  onClose,
}: RewardSheetProps) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const out = item.stock != null && item.stock <= 0;
  const short = Math.max(0, item.cost_gp - available);
  const can = item.available && !out && short === 0;
  const isTree = item.kind === 'tree';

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
    <div
      data-testid="reward-sheet-backdrop"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: forestA(0.55),
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        animation: 'fade__RewardSheet .2s ease-out both',
      }}
    >
      <style>
        {
          '@keyframes fade__RewardSheet{from{opacity:0}to{opacity:1}}@keyframes up__RewardSheet{from{transform:translateY(40px);opacity:.4}to{transform:none;opacity:1}}'
        }
      </style>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="reward-sheet-name"
        tabIndex={-1}
        data-testid="reward-sheet"
        onClick={(e) => e.stopPropagation()}
        style={{
          ...goldRim(28),
          borderRadius: '28px 28px 0 0',
          width: '100%',
          maxWidth: 480,
          maxHeight: '90dvh',
          display: 'flex',
          fontFamily: ff,
          color: INK,
          outline: 'none',
          animation: 'up__RewardSheet .25s ease-out both',
        }}
      >
        <div
          style={{
            ...goldRimInner(28),
            borderRadius: '24px 24px 0 0',
            flex: 1,
            minWidth: 0,
            overflowY: 'auto',
            boxSizing: 'border-box',
            background: cream,
            padding: '10px 16px calc(16px + env(safe-area-inset-bottom))',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <span
            aria-hidden="true"
            style={{ alignSelf: 'center', width: 48, height: 5, borderRadius: 3, background: goldDeep, opacity: 0.5 }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ flex: 1, fontWeight: 700, fontSize: 16, color: mutedOnCream }}>
              {t('rewards_detail_title')}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('common_close')}
              style={{
                ...goldPill,
                width: 48,
                height: 48,
                flexShrink: 0,
                borderRadius: 16,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
                color: INK,
                cursor: 'pointer',
              }}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <span
              aria-hidden="true"
              style={{
                ...iconTile(item.image ? cream : look.fill),
                width: 72,
                height: 72,
                borderRadius: 20,
                overflow: 'hidden',
                color: look.fill === leaf || look.fill === purple ? cream : INK,
              }}
            >
              {item.image ? (
                <img src={item.image} alt="" style={{ width: 56, height: 56, objectFit: 'contain' }} />
              ) : (
                <svg
                  width="40"
                  height="40"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d={look.icon} />
                </svg>
              )}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2
                id="reward-sheet-name"
                style={{ margin: 0, fontWeight: 800, fontSize: 21, lineHeight: 1.4, overflowWrap: 'anywhere' }}
              >
                <KeepWords text={name} />
              </h2>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '2px 10px', marginTop: 4 }}>
                <span style={{ fontWeight: 800, fontSize: 22, color: buttonGreen, fontVariantNumeric: 'tabular-nums' }}>
                  {t('rewards_n_gp', { gp: fmtNum(item.cost_gp) })}
                </span>
                {item.stock != null ? (
                  <span
                    style={{
                      fontWeight: 700,
                      fontSize: 15,
                      color: out ? saleRed : mutedOnCream,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {out ? t('rewards_detail_out') : t('rewards_detail_stock', { n: fmtNum(item.stock) })}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <hr style={divider} />

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              minHeight: 44,
              fontWeight: 800,
              fontSize: 16,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span>{t('rewards_detail_you_have', { gp: fmtNum(available) })}</span>
            {short ? (
              <span style={{ color: saleRed, fontWeight: 800 }}>
                {t('rewards_detail_need_more', { gp: fmtNum(short) })}
              </span>
            ) : null}
          </div>

          <hr style={divider} />

          <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h3 style={section}>{t('rewards_detail_how')}</h3>
            <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Row n={1}>{t('rewards_detail_step1')}</Row>
              <Row n={2}>{t(isTree ? 'redeem_tree_hint' : 'rewards_detail_step2')}</Row>
              <Row n={3}>{t('rewards_detail_step3')}</Row>
            </ol>
          </section>

          <hr style={divider} />

          <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h3 style={section}>{t('rewards_detail_terms')}</h3>
            <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Row>
                <b>{t('rewards_detail_term_expiry', { min: fmtNum(tokenMinutes) })}</b>
              </Row>
              <Row>{t('rewards_detail_term_once')}</Row>
              <Row>{t('rewards_detail_term_hold')}</Row>
            </ul>
            {isTree ? null : (
              <Link
                to={R.ShopList}
                style={{
                  alignSelf: 'flex-start',
                  minHeight: 48,
                  display: 'inline-flex',
                  alignItems: 'center',
                  fontWeight: 800,
                  fontSize: 16,
                  color: buttonGreen,
                }}
              >
                {t('rewards_detail_where')} ›
              </Link>
            )}
          </section>

          {error ? (
            <p role="alert" style={{ margin: 0, textAlign: 'center', fontWeight: 800, fontSize: 16, color: saleRed }}>
              {error}
            </p>
          ) : null}
          <button
            type="button"
            data-testid="reward-confirm"
            onClick={onConfirm}
            disabled={!can || busy}
            style={{
              ...primaryButton,
              height: 'auto',
              minHeight: 56,
              borderRadius: 18,
              fontFamily: ff,
              fontSize: 19,
              cursor: can ? 'pointer' : 'default',
              opacity: busy ? 0.7 : 1,
              ...(can
                ? null
                : {
                    background: lineOnCream,
                    color: mutedOnCream,
                    border: `3px solid ${lineOnCream}`,
                    boxShadow: 'none',
                  }),
            }}
          >
            {out
              ? t('rewards_detail_out')
              : short
                ? t('rewards_detail_need_more', { gp: fmtNum(short) })
                : t('rewards_detail_confirm', { gp: fmtNum(item.cost_gp) })}
          </button>
        </div>
      </div>
    </div>
  );
}
