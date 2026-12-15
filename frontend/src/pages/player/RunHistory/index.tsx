// RunHistory (/me/runs) — design/screens/RunHistory.dc.html. Header from GET /me/stats (runs, best run score, solo
// season rank); list from GET /me/runs (newest first): date (Bangkok), difficulty, run score, solo/team/school,
// stations passed, and the receipt PDF of an order the player bought and paid (GET /me/runs/:id/receipt.pdf).
// Joiners see who paid instead (teacher / team host). A finished run opens RunComplete (/run/complete?run=<id>).
import type { CSSProperties } from 'react';
import { Link, Navigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { MyRunItem } from '@bcq/shared';
import { receiptUrl, useMyRuns, useMyStats } from '@/api/me';
import { R } from '@/app/paths';
import { TAB_BAR_STICKY, TabBar } from '@/components/TabBar';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { buttonGreen, cream, creamA, forest, forestGround, goldPill, leaf, listRow, mutedOnCream, saleRed, secondaryButton, withAlpha } from '@/theme/themeA';
import { routeForError } from '../Station/errors';
import { KIND_KEY, MODE_BG, MODE_KEY, runDay } from '../Profile/format';
import { BackButton, PAGE_HEADER_ROW, PAGE_TITLE } from '@/components/PageHeader';

const INK = forest;
const ROW_H = 119;

export default function RunHistory() {
  const { t } = useTranslation();
  const lang = currentLang();
  const stats = useMyStats();
  const runs = useMyRuns();

  const err = routeForError(runs.error ?? stats.error);
  if (err && err !== R.ErrOffline) return <Navigate to={err} replace />;

  const s = stats.data;
  const tile: CSSProperties = { ...goldPill, color: INK, borderRadius: 18, padding: '10px 6px', textAlign: 'center' };
  const num: CSSProperties = { fontWeight: 800, fontSize: 26, lineHeight: '30px', fontVariantNumeric: 'tabular-nums' };
  const cap: CSSProperties = { fontWeight: 700, fontSize: 14, lineHeight: '22px', color: mutedOnCream };
  const items = runs.data?.items ?? [];
  const note: CSSProperties = { margin: '12px 0', textAlign: 'center', fontWeight: 700, fontSize: 16, lineHeight: 1.6, color: cream };

  return (
    <div lang={LANG_TAG[lang]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', ...forestGround, fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: cream, display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: '16px 16px 0', gap: 14 }}>
      <div style={PAGE_HEADER_ROW}>
        <BackButton to={R.Profile} />
        <h1 style={PAGE_TITLE}>{t('runhistory_run_history')}</h1>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
        <div style={tile}>
          <div style={num}>{s ? fmtNum(s.runs) : '–'}</div>
          <div style={cap}>{t('common_runs')}</div>
        </div>
        <div style={tile}>
          <div style={num}>{s ? fmtNum(s.best_score) : '–'}</div>
          <div style={cap}>{t('runhistory_best')}</div>
        </div>
        <div style={tile}>
          <div style={num}>{s?.season_rank ? t('me_rank_n', { rank: fmtNum(s.season_rank) }) : '–'}</div>
          <div style={cap}>{t('runhistory_season_rank')}</div>
        </div>
      </div>

      {runs.isPending ? (
        <span role="status" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
          {t('me_loading')}
        </span>
      ) : null}
      <div role="list" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {items.map((r, i) => (
          <RunCard key={r.id} r={r} delay={`${0.1 + i * 0.08}s`} />
        ))}
        {runs.data && items.length === 0 ? <p style={note}>{t('runhistory_empty')}</p> : null}
        {runs.isPending ? (
          <>
            {[0, 1, 2].map((i) => (
              <span key={i} aria-hidden="true" className="bcq-skeleton" style={{ display: 'block', height: ROW_H, borderRadius: 20, background: creamA(0.6) }} />
            ))}
          </>
        ) : null}
        {runs.error && !runs.data ? (
          <button type="button" onClick={() => runs.refetch()} style={{ ...secondaryButton, height: 52, fontFamily: 'inherit', fontSize: 17 }}>
            {t('me_load_failed')} {t('common_try_again')}
          </button>
        ) : null}
      </div>

      <div style={{ marginTop: 'auto' }} />
      <div style={{ margin: '0 -16px', ...TAB_BAR_STICKY }}>
        <TabBar active="me" />
      </div>
    </div>
  );
}

function RunCard({ r, delay }: { r: MyRunItem; delay: string }) {
  const { t } = useTranslation();
  const lang = currentLang();
  const finished = r.status === 'completed' || r.stations_done >= r.stations_total;
  const head = (
    <>
      <span style={{ fontWeight: 800, fontSize: 18 }}>{runDay(r.play_date, t, lang)}</span>
      <span style={{ height: 28, padding: '0 10px', borderRadius: 999, background: MODE_BG[r.mode], color: INK, display: 'inline-flex', alignItems: 'center', fontWeight: 800, fontSize: 14 }}>{t(MODE_KEY[r.mode])}</span>
      <span style={{ marginLeft: 'auto', fontWeight: 800, fontSize: 22, fontVariantNumeric: 'tabular-nums' }}>{fmtNum(r.run_score)}</span>
    </>
  );
  const headStyle: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8 };
  const chip: CSSProperties = { marginLeft: 'auto', height: 48, padding: '0 12px', borderRadius: 14, background: withAlpha(leaf, 0.14), border: '2px solid transparent', display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 800, fontSize: 14, color: INK, boxSizing: 'border-box' };
  const icon = (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
      <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />
    </svg>
  );
  const payer = r.kind === 'school' ? t('runhistory_teacher_paid') : t('runhistory_host_paid');
  const paidLabel = !r.is_buyer ? payer : r.amount_paid != null ? t('me_baht', { amount: fmtNum(r.amount_paid) }) : t('runhistory_unpaid');

  return (
    <div role="listitem" style={{ ...listRow, minHeight: ROW_H, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 8, animation: `rise .4s ease-out ${delay} both` }}>
      {finished ? (
        <Link to={`${R.RunComplete}?run=${r.id}`} aria-label={`${t('runhistory_view_result')} · ${runDay(r.play_date, t, lang)}`} style={{ ...headStyle, color: INK, margin: '-9px -14px', padding: '9px 14px', borderRadius: 17 }}>
          {head}
        </Link>
      ) : (
        <div style={headStyle}>{head}</div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 8px', fontWeight: 700, fontSize: 15, color: mutedOnCream, whiteSpace: 'nowrap' }}>
        <span>{t(KIND_KEY[r.kind])}</span>
        <span>{t('me_stations_n', { done: fmtNum(r.stations_done), total: fmtNum(r.stations_total) })}</span>
        {r.order_status === 'refunded' ? <span style={{ color: saleRed, fontWeight: 800 }}>{t('runhistory_refunded')}</span> : null}
        {r.receipt_path ? (
          <a href={receiptUrl(r.receipt_path)} download aria-label={t('runhistory_receipt_aria', { code: r.order_code ?? '' })} style={{ ...chip, border: `2px solid ${buttonGreen}` }}>
            {icon}
            {t('runhistory_receipt')} {paidLabel}
          </a>
        ) : (
          <span style={chip}>
            {icon}
            {t('runhistory_receipt')} {paidLabel}
          </span>
        )}
      </div>
    </div>
  );
}
