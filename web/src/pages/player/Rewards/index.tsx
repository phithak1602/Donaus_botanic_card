// Rewards (/rewards) — design/screens/Rewards.dc.html. GET /rewards: GP usable now (= baht), the discount stepper
// (min/step from the rules, top = the server's largest choice; 04 §8) → POST /redemptions {kind:'discount'} → RedeemQR,
// reward items (tap → POST /redemptions {kind:'item'}; locked when the server says not available), links to GPHistory
// and ShopList. A QR made earlier and still valid shows as a link back to it.
// Owner, 2026-12-08: "too big, fills the page": a smaller layout than the design (balance strip, stepper,
// prize tiles with their names), the two parts under small headings, so the page breathes above the tab bar.
import { useCallback, useState, type CSSProperties } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { playSound } from '@/games/_shared/sound';
import { gpToBaht, type RewardItemView, type RewardKind } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { useCreateRedemption, useRewards } from '@/api/rewards';
import { IMG } from '@/assets/manifest';
import { P, R } from '@/app/paths';
import { GameImage } from '@/components/GameImage';
import { TabBar } from '@/components/TabBar';
import { HomeButton } from '@/components/HomeButton';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { routeForError } from '../Station/errors';
import { defaultGp, discountBounds, loc, snapGp } from './format';
import { PAGE_HEADER_ROW, PAGE_TITLE } from '@/components/PageHeader';
import { RewardSheet } from './RewardSheet';

const INK = '#1B3B2B';
const ff = "Prompt, 'Noto Sans SC'";

/** Icon + colour of a reward tile (design icons): by the kind set in AdminShops, else picked from the English name. */
const ITEM_LOOK: { kind: RewardKind; re: RegExp; fill: string; icon: string }[] = [
  { kind: 'wallpaper', re: /wallpaper|sticker/i, fill: '#B9D9EA', icon: 'M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4' },
  { kind: 'drink', re: /drink|coffee|tea/i, fill: '#E8B4C8', icon: 'M6 8h12l-1.5 12h-9zM5 8h14M9 8l1-5h4' },
  { kind: 'discount', re: /%|off/i, fill: '#F4C9A8', icon: 'M5 19 19 5M7 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z' },
  { kind: 'seeds', re: /seed|plant/i, fill: '#BFE3B4', icon: 'M12 20v-8M12 12c-3 0-6-2-6-6 3 0 6 2 6 6zM12 12c3 0 6-2 6-6-3 0-6 2-6 6z' },
  { kind: 'card', re: /card|pin/i, fill: '#F7E6B8', icon: 'M7 3h10v18H7zM10 7h4M10 17h4' },
];
const ITEM_DEFAULT = { fill: '#E8C95A', icon: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0' };
const lookOf = (w: RewardItemView) =>
  w.kind
    ? (ITEM_LOOK.find((l) => l.kind === w.kind) ?? ITEM_DEFAULT)
    : (ITEM_LOOK.find((l) => l.re.test(w.name.en ?? w.name.th ?? '')) ?? ITEM_DEFAULT);

const heading: CSSProperties = { margin: '4px 4px -4px', fontWeight: 800, fontSize: 16, color: '#55685C' };

const ERR_KEYS = ['REDEEM_MIN', 'REDEEM_STEP', 'GP_NOT_ENOUGH', 'REWARD_NOT_FOUND', 'REWARD_OUT_OF_STOCK', 'RATE_LIMITED', 'OFFLINE'];

const pillLink: CSSProperties = { flexShrink: 0, height: 40, boxSizing: 'border-box', padding: '0 12px', borderRadius: 999, border: `3px solid ${INK}`, background: '#FFFDF8', color: INK, display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 15 };
// the design leaves these two buttons in the browser's button font (no font-family): − and + as plain symbols
const stepBtn: CSSProperties = { width: 50, height: 50, flexShrink: 0, padding: 0, borderRadius: 16, border: `3px solid ${INK}`, background: '#F7F2E6', boxShadow: `0 3px 0 ${INK}`, fontSize: 28, fontWeight: 800, color: INK, lineHeight: 1, fontFamily: 'Arial, sans-serif' };

export default function Rewards() {
  const { t } = useTranslation();
  const lang = currentLang();
  const nav = useNavigate();
  const q = useRewards();
  const create = useCreateRedemption();
  const [pick, setPick] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  /** reward whose details are open (bottom sheet) */
  const [openId, setOpenId] = useState<number | null>(null);
  const data = q.data;
  const closeSheet = useCallback(() => {
    setOpenId(null);
    setErr(null);
  }, []);

  const errRoute = q.error ? routeForError(q.error) : null;
  if (errRoute && errRoute !== R.ErrOffline) return <Navigate to={errRoute} replace />;

  const bounds = data ? discountBounds(data) : { min: 500, step: 100, max: 0 };
  const gp = data ? (pick == null ? defaultGp(data) : snapGp(pick, bounds)) : 0;
  const can = gp > 0;
  const baht = data ? gpToBaht(gp, data.rate) : 0;

  const redeem = (body: Parameters<typeof create.mutate>[0]) => {
    if (create.isPending) return;
    setErr(null);
    create.mutate(body, {
      onSuccess: (r) => {
        playSound('coin');
        nav(P.redeem(r.token));
      },
      onError: (e) => {
        const route = routeForError(e);
        if (route && route !== R.ErrOffline && route !== R.ErrNotFound) return nav(route);
        const code = isApiError(e) && ERR_KEYS.includes(e.code) ? e.code : 'generic';
        setErr(t(`rewards_err_${code}`, { min: fmtNum(bounds.min), step: fmtNum(bounds.step) }));
        if (code !== 'OFFLINE') q.refetch();
      },
    });
  };

  const pending = data?.pending[0];
  const open = openId == null ? null : (data?.items.find((w) => w.id === openId) ?? null);

  return (
    <div lang={LANG_TAG[lang]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', background: '#F7F2E6', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: INK, display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '16px 16px 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={PAGE_HEADER_ROW}>
          <HomeButton />
          <h1 style={PAGE_TITLE}>{t('common_rewards')}</h1>
          <Link to={R.GPHistory} style={pillLink}>
            {t('rewards_history')}
          </Link>
          <Link to={R.ShopList} style={{ ...pillLink, marginLeft: -4 }}>
            {t('rewards_shops')}
          </Link>
        </div>

        <div style={{ position: 'relative', overflow: 'hidden', background: INK, color: '#F7F2E6', border: '3px solid #0E2419', boxShadow: '0 5px 0 #0E2419', borderRadius: 22, padding: '0 12px 0 14px', display: 'flex', alignItems: 'center', gap: 12, height: 92, boxSizing: 'border-box' }}>
          {[0, 1, 2, 3, 4].map((i) => (
            <img key={i} src={IMG.coin} alt="" aria-hidden="true" style={{ width: 14, height: 14, objectFit: 'contain', position: 'absolute', left: 80 + i * 46, top: -20, opacity: 0.8, animation: `coin-fall ${2.2 + (i % 3) * 0.4}s linear ${-(i * 0.5)}s infinite` }} />
          ))}
          <img src={IMG.coin} alt="" aria-hidden="true" style={{ width: 48, height: 48, objectFit: 'contain', position: 'relative', flexShrink: 0 }} />
          <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 900, fontSize: 32, lineHeight: 1.05, color: '#E8C95A' }}>{data ? fmtNum(data.available) : '–'}</div>
            <div style={{ fontWeight: 800, fontSize: 16 }}>{t('rewards_gp_baht', { baht: data ? fmtNum(data.available_baht) : '–' })}</div>
          </div>
          <GameImage src={IMG.mascot_chompu} alt={t('common_chompoonut')} style={{ position: 'relative', alignSelf: 'flex-end', width: 66, height: 82, objectFit: 'contain', objectPosition: 'bottom', animation: 'bob 2s ease-in-out infinite' }} />
        </div>

        {pending ? (
          <Link to={P.redeem(pending.token)} style={{ display: 'flex', alignItems: 'center', minHeight: 48, padding: '0 14px', borderRadius: 16, background: '#E8C95A', border: `3px solid ${INK}`, boxSizing: 'border-box', color: INK, fontWeight: 900, fontSize: 16 }}>
            {t('rewards_pending_qr', { what: pending.kind === 'discount' ? t('rewards_save_baht', { baht: fmtNum(pending.baht ?? 0) }) : loc(pending.reward?.name, lang) })}
          </Link>
        ) : null}

        <h2 style={heading}>{t('rewards_discount_title')}</h2>
        <div style={{ background: '#FFFDF8', border: `3px solid ${INK}`, boxShadow: `0 4px 0 ${INK}`, borderRadius: 22, padding: 12, display: 'flex', flexDirection: 'column', gap: 10, animation: 'rise .5s ease-out .1s both' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <button type="button" onClick={() => setPick(Math.max(bounds.min, gp - bounds.step))} disabled={!can || gp <= bounds.min} aria-label={t('rewards_minus_gp', { gp: fmtNum(bounds.step) })} style={{ ...stepBtn, opacity: !can || gp <= bounds.min ? 0.5 : 1 }}>
              −
            </button>
            <div aria-live="polite" style={{ textAlign: 'center', minWidth: 0 }}>
              {data && !can ? (
                <div style={{ fontWeight: 800, fontSize: 16, lineHeight: 1.3, padding: '0 4px' }}>{t('rewards_below_min', { gp: fmtNum(Math.max(0, bounds.min - data.available)), min: fmtNum(bounds.min) })}</div>
              ) : (
                <>
                  <div style={{ fontWeight: 900, fontSize: 26, lineHeight: 1.15 }}>{t('rewards_save_baht', { baht: fmtNum(baht) })}</div>
                  <div style={{ fontWeight: 700, fontSize: 16, color: '#55685C' }}>{t('rewards_n_gp', { gp: fmtNum(gp) })}</div>
                </>
              )}
            </div>
            <button type="button" onClick={() => setPick(Math.min(bounds.max, gp + bounds.step))} disabled={!can || gp >= bounds.max} aria-label={t('rewards_plus_gp', { gp: fmtNum(bounds.step) })} style={{ ...stepBtn, opacity: !can || gp >= bounds.max ? 0.5 : 1 }}>
              +
            </button>
          </div>
          <button
            type="button"
            onClick={() => redeem({ kind: 'discount', gp })}
            disabled={!can || create.isPending}
            aria-describedby="rewards-bill-rule"
            style={{ position: 'relative', overflow: 'hidden', display: 'flex', justifyContent: 'center', alignItems: 'center', boxSizing: 'border-box', padding: 0, height: 52, borderRadius: 16, background: can ? '#E8C95A' : '#D9D2C0', border: `3px solid ${INK}`, boxShadow: `0 4px 0 ${INK}`, color: INK, fontFamily: ff, fontWeight: 900, fontSize: 19, animation: can ? 'pulse 1.6s ease-in-out infinite' : undefined }}
          >
            {can ? <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, width: '40%', background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.6), transparent)', animation: 'shine 2.4s ease-in-out infinite' }} /> : null}
            {t('rewards_use_discount')}
          </button>
          <span id="rewards-bill-rule" className="sr-only">
            {t('rewards_max_bill', { pct: data?.rules.max_percent_of_bill ?? 50 })}
          </span>
          {err && !open ? (
            <p role="alert" style={{ margin: 0, textAlign: 'center', fontWeight: 800, fontSize: 16, color: '#C8553D' }}>
              {err}
            </p>
          ) : null}
          {q.error && !data ? (
            <button type="button" onClick={() => q.refetch()} style={{ height: 48, borderRadius: 16, border: `3px solid ${INK}`, background: '#FFFDF8', color: INK, fontWeight: 900, fontSize: 17 }}>
              {t('common_try_again')}
            </button>
          ) : null}
        </div>

        {data?.items.length ? <h2 style={heading}>{t('rewards_items_title')}</h2> : null}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
          {(data?.items ?? []).map((w, i) => {
            const look = lookOf(w);
            const name = loc(w.name, lang);
            const cost = fmtNum(w.cost_gp);
            return (
              <button
                key={w.id}
                type="button"
                aria-haspopup="dialog"
                data-testid="reward-tile"
                onClick={() => {
                  setErr(null);
                  setOpenId(w.id);
                }}
                aria-label={t(w.available ? 'rewards_item_aria' : 'rewards_item_locked_aria', { name, gp: cost })}
                title={name}
                style={{ position: 'relative', boxSizing: 'border-box', width: '100%', minWidth: 0, minHeight: 104, margin: 0, padding: '8px 6px 9px', borderRadius: 18, border: `3px solid ${INK}`, background: w.available ? '#FFFDF8' : '#ECE6D8', boxShadow: `0 4px 0 ${INK}`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start', gap: 3, fontFamily: ff, color: INK, opacity: w.available ? 1 : 0.75, animation: `rise .5s ease-out ${(0.2 + i * 0.08).toFixed(2)}s both`, cursor: 'pointer' }}
              >
                <span aria-hidden="true" style={{ width: 40, height: 40, flexShrink: 0, borderRadius: '50%', background: w.image ? '#F7F2E6' : look.fill, border: `2px solid ${INK}`, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                  {w.image ? (
                    <img src={w.image} alt="" style={{ width: 30, height: 30, objectFit: 'contain' }} />
                  ) : (
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="#FFFDF8" stroke={INK} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                      <path d={look.icon} />
                    </svg>
                  )}
                </span>
                <span aria-hidden="true" style={{ maxWidth: '100%', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', textAlign: 'center', overflowWrap: 'anywhere', fontWeight: 800, fontSize: 16, lineHeight: 1.2 }}>{name}</span>
                <span style={{ fontWeight: 900, fontSize: 16, lineHeight: 1.15, color: w.available ? '#2F7D4A' : '#55685C' }}>{t('rewards_n_gp', { gp: cost })}</span>
                <span aria-hidden="true" style={{ position: 'absolute', right: -7, top: -7, width: 26, height: 26, borderRadius: '50%', background: INK, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: w.available ? 0 : 1 }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="#E8C95A" aria-hidden="true">
                    <rect x="5" y="11" width="14" height="10" rx="2" />
                    <path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="#E8C95A" strokeWidth="2.5" />
                  </svg>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 34 }} />
      <TabBar active="rewards" />
      {open && data ? (
        <RewardSheet
          item={open}
          name={loc(open.name, lang)}
          look={lookOf(open)}
          available={data.available}
          tokenMinutes={data.rules.token_minutes}
          busy={create.isPending}
          error={err}
          onConfirm={() => redeem({ kind: 'item', reward_id: open.id })}
          onClose={closeSheet}
        />
      ) : null}
    </div>
  );
}
