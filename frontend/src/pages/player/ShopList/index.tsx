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
import { cream, forest, forestGround, gold, goldPill, iconTile, leaf, listRow, lime, mutedOnCream, purple, secondaryButton, creamA } from '@/theme/themeA';

const INK = forest;

const KIND_LOOK: Record<ShopView['kind'], { bg: string; icon: string }> = {
  drink: { bg: gold, icon: 'M4 9h13v5a6 6 0 0 1-12 0zM17 10h2a2 2 0 0 1 0 4h-2M8 3v3M12 3v3' },
  food: { bg: leaf, icon: 'M4 11h16a8 8 0 0 1-16 0zM8 7c0-2 2-2 2-4M12 7c0-2 2-2 2-4' },
  souvenir: { bg: purple, icon: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13' },
  plants: { bg: lime, icon: 'M7 14h10l-1.5 7h-7zM12 14V8M12 9c-3-4-7-3-6 0 2 2 4 1 6 0zM12 9c3-4 7-3 6 0-2 2-4 1-6 0z' },
  other: { bg: gold, icon: 'M4 10h16v10H4zM3 6h18l-1 4H4zM9 20v-5h6v5' },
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
    <div lang={LANG_TAG[lang]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', ...forestGround, fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: cream, display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: '16px 16px 0', gap: 12 }}>
      <div style={PAGE_HEADER_ROW}>
        <BackButton to={R.Rewards} />
        <h1 style={PAGE_TITLE}>{t('shoplist_where_to_use')}</h1>
        <span aria-label={data ? t('shoplist_gp_aria', { gp: fmtNum(data.available) }) : undefined} style={{ ...goldPill, display: 'inline-flex', alignItems: 'center', gap: 6, height: 48, padding: '0 12px 0 6px', borderRadius: 999, color: INK, fontWeight: 800, fontSize: 18, fontVariantNumeric: 'tabular-nums' }}>
          <img src={IMG.coin} alt="GP" style={{ width: 32, height: 32, flexShrink: 0, objectFit: 'contain' }} />
          {data ? fmtNum(data.available) : '–'}
        </span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {!shops.data && !shops.error ? [0, 1, 2, 3].map((i) => <span key={i} aria-hidden="true" className="bcq-skeleton" style={{ display: 'block', height: 76, borderRadius: 20, background: creamA(0.6) }} />) : null}
        {(shops.data ?? []).map((s, i) => {
          const look = KIND_LOOK[s.kind] ?? KIND_LOOK.other;
          // the spot ("หน้าโรงเรือน 7", set in AdminShops) when the shop has one, else the kind
          const where = loc(s.location, lang) || t(`shoplist_kind_${s.kind}`);
          return (
            <Link key={s.id} to={tileTo} style={{ ...listRow, position: 'relative', minHeight: 76, display: 'flex', alignItems: 'center', gap: 12, padding: '8px 14px', textDecoration: 'none', animation: `rise .4s ease-out ${(0.05 + i * 0.05).toFixed(2)}s both` }}>
              <span style={iconTile(look.bg)}>
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d={look.icon} />
                </svg>
              </span>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', lineHeight: 1.4 }}>
                <span style={{ fontWeight: 800, fontSize: 17, overflowWrap: 'anywhere' }}>{loc(s.name, lang)}</span>
                <span style={{ fontWeight: 700, fontSize: 14, color: mutedOnCream, overflowWrap: 'anywhere' }}>{where}</span>
              </span>
            </Link>
          );
        })}
      </div>

      <h2 style={{ margin: '4px 0 0', fontWeight: 800, fontSize: 22, lineHeight: '35px', color: cream }}>{t('shoplist_used')}</h2>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {data && data.recent.length === 0 ? <p style={{ margin: 0, fontWeight: 700, fontSize: 16, lineHeight: 1.6, color: cream }}>{t('shoplist_no_history')}</p> : null}
        {(data?.recent ?? []).map((h) => (
          <HistoryRow key={h.token} h={h} />
        ))}
        {!data && !err ? [0, 1].map((i) => <span key={i} aria-hidden="true" className="bcq-skeleton" style={{ display: 'block', height: 64, borderRadius: 20, background: creamA(0.6) }} />) : null}
        {err && !data ? (
          <button type="button" onClick={() => (shops.error ? shops.refetch() : rw.refetch())} style={{ ...secondaryButton, height: 52, fontFamily: 'inherit', fontSize: 17, cursor: 'pointer' }}>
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
    <div style={{ ...listRow, display: 'flex', alignItems: 'center', gap: 10, minHeight: 64, padding: '6px 14px' }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ ...ellipsis, fontWeight: 800, fontSize: 16, lineHeight: 1.4 }}>{title}</span>
        <span style={{ display: 'block', fontWeight: 700, fontSize: 14, lineHeight: 1.4, color: mutedOnCream }}>{when}</span>
      </span>
      <span style={{ textAlign: 'right', maxWidth: '45%' }}>
        <span style={{ display: 'block', fontWeight: 800, fontSize: 17, lineHeight: 1.4, fontVariantNumeric: 'tabular-nums' }}>{t('shoplist_minus_gp', { gp: fmtNum(h.gp) })}</span>
        <span style={{ ...ellipsis, fontWeight: 700, fontSize: 14, lineHeight: 1.4, color: mutedOnCream }}>{sub}</span>
      </span>
    </div>
  );
}
