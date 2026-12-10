// GPHistory (/rewards/history) — design/screens/GPHistory.dc.html. GET /me/gp-ledger?filter=all|in|out (newest
// first, cursor paging → "show more"): what each row was for (reason + station / shop / reward / staff note), when
// (Bangkok, "today hh:mm"), ± GP. Header: the balance and the season end the GP can be used until (04 §5).
import { useState, type CSSProperties } from 'react';
import { Navigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import type { LedgerItem, Lang } from '@bcq/shared';
import { useGpLedger, type LedgerFilter } from '@/api/rewards';
import { IMG } from '@/assets/manifest';
import { R } from '@/app/paths';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { routeForError } from '../Station/errors';
import { bkkLongDate, loc, whenParts } from '../Rewards/format';
import { BackButton, PAGE_HEADER_ROW, PAGE_TITLE } from '@/components/PageHeader';

const INK = '#1B3B2B';
const DARK = '#0E2419';

const TABS: [LedgerFilter, string][] = [
  ['all', 'gphistory_all'],
  ['in', 'gphistory_in'],
  ['out', 'gphistory_out'],
];

/** Key of the reason word; quiz/scan/duel-win reuse the design texts. */
function reasonKey(r: LedgerItem): string {
  switch (r.reason) {
    case 'quiz':
      return 'gphistory_quiz';
    case 'scan':
      return 'gphistory_scan';
    case 'duel':
      return r.delta > 0 ? 'gphistory_duel' : 'gphistory_reason_duel';
    case 'redeem':
      return r.detail?.reward ? 'gphistory_reason_redeem_item' : 'gphistory_reason_redeem';
    default:
      return `gphistory_reason_${r.reason}`;
  }
}

/** "ผลเกม สถานี 9", "การ์ดสำรวจ หญ้าต้น", "ส่วนลด ร้านกาแฟเรือนกระจก", "ปรับโดยพนักงาน ระบบล่ม" */
function rowLabel(r: LedgerItem, t: TFunction, lang: Lang): string {
  const what = t(reasonKey(r));
  const d = r.detail;
  const detail =
    d == null
      ? ''
      : d.station != null
        ? t('gphistory_station_n', { n: d.station })
        : d.plant
          ? d.plant
          : d.reward
            ? loc(d.reward, lang)
            : d.shop
              ? loc(d.shop, lang)
              : (d.note ?? '');
  return detail ? t('gphistory_label', { what, detail }) : what;
}

export default function GPHistory() {
  const { t } = useTranslation();
  const lang = currentLang();
  const [tab, setTab] = useState<LedgerFilter>('all');
  const q = useGpLedger(tab);
  const pages = q.data?.pages;
  const head = pages?.[0];
  const rows = pages?.flatMap((p) => p.items) ?? [];

  const errRoute = q.error ? routeForError(q.error) : null;
  if (errRoute && errRoute !== R.ErrOffline) return <Navigate to={errRoute} replace />;

  const tabBtn = (on: boolean): CSSProperties => ({ flex: 1, height: 48, borderRadius: 16, border: `3px solid ${INK}`, background: on ? INK : '#FFFDF8', color: on ? '#F7F2E6' : INK, fontWeight: 900, fontSize: 17 });

  return (
    <div lang={LANG_TAG[lang]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', background: '#F7F2E6', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: INK, display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: '16px 16px 24px', gap: 14 }}>
      <div style={PAGE_HEADER_ROW}>
        <BackButton to={R.Rewards} />
        <h1 style={PAGE_TITLE}>{t('gphistory_title')}</h1>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 24, background: INK, color: '#F7F2E6', border: `3px solid ${DARK}`, boxShadow: `0 5px 0 ${DARK}` }}>
        <img src={IMG.coin} alt="" aria-hidden="true" style={{ width: 52, height: 52, objectFit: 'contain' }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 900, fontSize: 34, lineHeight: 1, color: '#E8C95A' }}>{head ? t('rewards_n_gp', { gp: fmtNum(head.gp_balance) }) : '–'}</div>
          {head?.expires_at ? <div style={{ fontWeight: 700, fontSize: 15, lineHeight: '23.8px', color: '#CFE0D2' }}>{t('gphistory_expiry_d', { date: bkkLongDate(head.expires_at, lang) })}</div> : null}
        </div>
      </div>

      <div role="tablist" style={{ display: 'flex', gap: 8 }}>
        {TABS.map(([id, key]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} aria-controls="gphistory-list" onClick={() => setTab(id)} style={tabBtn(tab === id)}>
            {t(key)}
          </button>
        ))}
      </div>

      <div id="gphistory-list" role="list" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {rows.map((r) => (
          <Row key={r.id} r={r} />
        ))}
        {pages && rows.length === 0 ? <p style={{ margin: '12px 0', textAlign: 'center', fontWeight: 700, fontSize: 16, color: '#55685C' }}>{t('gphistory_empty')}</p> : null}
      </div>

      {q.hasNextPage ? (
        <button type="button" disabled={q.isFetchingNextPage} onClick={() => q.fetchNextPage()} style={{ height: 52, borderRadius: 18, border: `3px solid ${INK}`, boxShadow: `0 4px 0 ${INK}`, background: '#FFFDF8', color: INK, fontWeight: 900, fontSize: 17 }}>
          {t('gphistory_load_more')}
        </button>
      ) : null}
      {q.error && !pages ? (
        <button type="button" onClick={() => q.refetch()} style={{ height: 52, borderRadius: 18, border: `3px solid ${INK}`, boxShadow: `0 4px 0 ${INK}`, background: '#FFFDF8', color: INK, fontWeight: 900, fontSize: 17 }}>
          {t('common_try_again')}
        </button>
      ) : null}
    </div>
  );
}

function Row({ r }: { r: LedgerItem }) {
  const { t } = useTranslation();
  const lang = currentLang();
  const w = whenParts(r.created_at, lang);
  const when = w.today ? t('rewards_today_at', { time: w.time }) : t('rewards_date_at', { date: w.date, time: w.time });
  const delta = `${r.delta > 0 ? '+' : '−'}${fmtNum(Math.abs(r.delta))}`;
  return (
    <div role="listitem" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 18, background: '#FFFDF8', border: `3px solid ${INK}` }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 900, fontSize: 17, lineHeight: 1.2, overflowWrap: 'anywhere' }}>{rowLabel(r, t, lang)}</div>
        <div style={{ fontWeight: 700, fontSize: 14, lineHeight: '22.1px', color: '#55685C' }}>{when}</div>
      </div>
      <span style={{ fontWeight: 900, fontSize: 20, color: r.delta > 0 ? '#2F7D4A' : '#C8553D' }}>{delta}</span>
    </div>
  );
}
