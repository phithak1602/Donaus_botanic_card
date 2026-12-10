// ShopList (/rewards/shops) — design/screens/ShopList.dc.html. GET /shops: the shops that take the discount QR
// (icon + colour by kind, the spot when the API gives one, else the kind) and GET /rewards: GP usable now and the
// latest redemptions ("ใช้ไปแล้ว"). A shop tile opens the QR still waiting to be scanned, else Rewards to make one.
import type { CSSProperties } from 'react';
import { Link, Navigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { RedemptionHistoryItem, ShopView } from '@bcq/shared';
import { useRewards, useShops } from '@/api/rewards';
import { IMG } from '@/assets/manifest';
import { P, R } from '@/app/paths';
import { TAB_BAR_STICKY, TabBar } from '@/components/TabBar';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { routeForError } from '../Station/errors';
import { loc, whenParts } from '../Rewards/format';
import { BackButton, PAGE_HEADER_ROW, PAGE_TITLE } from '@/components/PageHeader';

const DARK = '#0E2419';
const INK = '#1B3B2B';

const KIND_LOOK: Record<ShopView['kind'], { bg: string; icon: string }> = {
  drink: { bg: '#F7E6B8', icon: 'M4 9h13v5a6 6 0 0 1-12 0zM17 10h2a2 2 0 0 1 0 4h-2M8 3v3M12 3v3' },
  food: { bg: '#FFFDF8', icon: 'M4 11h16a8 8 0 0 1-16 0zM8 7c0-2 2-2 2-4M12 7c0-2 2-2 2-4' },
  souvenir: { bg: '#E4EFE3', icon: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13' },
  plants: { bg: '#BFE3B4', icon: 'M7 14h10l-1.5 7h-7zM12 14V8M12 9c-3-4-7-3-6 0 2 2 4 1 6 0zM12 9c3-4 7-3 6 0-2 2-4 1-6 0z' },
  other: { bg: '#FFFDF8', icon: 'M4 10h16v10H4zM3 6h18l-1 4H4zM9 20v-5h6v5' },
};


export default function ShopList() {
  const { t } = useTranslation();
  const lang = currentLang();
  const shops = useShops();
  const rw = useRewards();
  const data = rw.data;

  const err = shops.error ?? rw.error;
  const errRoute = err ? routeForError(err) : null;
  if (errRoute && errRoute !== R.ErrOffline) return <Navigate to={errRoute} replace />;

  const pending = data?.pending[0];
  const tileTo = pending ? P.redeem(pending.token) : R.Rewards;

  return (
    <div lang={LANG_TAG[lang]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', background: INK, fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: '16px 16px 0', gap: 12 }}>
      <div style={PAGE_HEADER_ROW}>
        <BackButton to={R.Rewards} />
        <h1 style={PAGE_TITLE}>{t('shoplist_where_to_use')}</h1>
        <span aria-label={data ? t('shoplist_gp_aria', { gp: fmtNum(data.available) }) : undefined} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 48, boxSizing: 'border-box', padding: '0 12px 0 6px', borderRadius: 999, background: '#FFFDF8', color: INK, border: `3px solid ${DARK}`, fontWeight: 900, fontSize: 18 }}>
          <img src={IMG.coin} alt="GP" style={{ width: 32, height: 32, flexShrink: 0, objectFit: 'contain' }} />
          {data ? fmtNum(data.available) : '–'}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        {(shops.data ?? []).map((s, i) => {
          const look = KIND_LOOK[s.kind] ?? KIND_LOOK.other;
          // the spot ("หน้าโรงเรือน 7", set in AdminShops) when the shop has one, else the kind
          const where = loc(s.location, lang) || t(`shoplist_kind_${s.kind}`);
          return (
            <Link key={s.id} to={tileTo} style={{ position: 'relative', height: 128, borderRadius: 22, background: look.bg, border: `3px solid ${DARK}`, boxShadow: `0 5px 0 ${DARK}`, color: INK, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, textAlign: 'center', padding: 6, animation: `rise .4s ease-out ${(0.05 + i * 0.05).toFixed(2)}s both` }}>
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={look.icon} />
              </svg>
              <span style={{ fontWeight: 900, fontSize: 16, lineHeight: 1.15 }}>{loc(s.name, lang)}</span>
              <span style={{ fontWeight: 800, fontSize: 13, color: '#55685C' }}>{where}</span>
            </Link>
          );
        })}
      </div>

      <h2 style={{ margin: '4px 0 0', fontWeight: 900, fontSize: 22, lineHeight: '35px' }}>{t('shoplist_used')}</h2>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {data && data.recent.length === 0 ? <p style={{ margin: 0, fontWeight: 700, fontSize: 16, color: '#CFE0D2' }}>{t('shoplist_no_history')}</p> : null}
        {(data?.recent ?? []).map((h) => (
          <HistoryRow key={h.token} h={h} />
        ))}
        {err && !data ? (
          <button type="button" onClick={() => (shops.error ? shops.refetch() : rw.refetch())} style={{ height: 48, borderRadius: 16, border: `3px solid ${DARK}`, background: '#FFFDF8', color: INK, fontWeight: 900, fontSize: 17 }}>
            {t('common_try_again')}
          </button>
        ) : null}
      </div>
      <div style={{ margin: '0 -16px', ...TAB_BAR_STICKY }}>
        <TabBar active="rewards" />
      </div>
    </div>
  );
}

function HistoryRow({ h }: { h: RedemptionHistoryItem }) {
  const { t } = useTranslation();
  const lang = currentLang();
  const w = whenParts(h.redeemed_at ?? h.created_at, lang);
  const when = w.today ? t('rewards_today_at', { time: w.time }) : t('rewards_date_at', { date: w.date, time: w.time });
  const title = loc(h.shop?.name, lang) || loc(h.reward?.name, lang);
  const sub = h.kind === 'discount' ? t('rewards_save_baht', { baht: fmtNum(h.baht ?? 0) }) : h.shop ? loc(h.reward?.name, lang) : t('gphistory_reason_redeem_item');
  const ellipsis: CSSProperties = { display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, height: 58, padding: '0 14px', borderRadius: 18, background: 'rgba(247, 242, 230, 0.1)', border: `3px solid ${DARK}` }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ ...ellipsis, fontWeight: 900, fontSize: 16 }}>{title}</span>
        <span style={{ fontWeight: 700, fontSize: 13, color: '#CFE0D2' }}>{when}</span>
      </span>
      <span style={{ textAlign: 'right', maxWidth: '45%' }}>
        <span style={{ display: 'block', fontWeight: 900, fontSize: 17, color: '#E8C95A' }}>{t('shoplist_minus_gp', { gp: fmtNum(h.gp) })}</span>
        <span style={{ ...ellipsis, fontWeight: 700, fontSize: 13, color: '#CFE0D2' }}>{sub}</span>
      </span>
    </div>
  );
}
