// Legal (/legal/:doc, doc = terms | privacy) — design/screens/Legal.dc.html. Tabs terms / privacy, the summary
// cards (design texts legal_t*/legal_p*), "updated" = effective date of the full document (GET /legal/:doc), and
// "read the full text" → /legal/<doc>?full=1 in a new tab: title, version, date and the full text from
// settings.legal_docs in the current language (placeholder until the legal team's text arrives, docs/11 C9).
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { LEGAL_DOCS, type LegalDoc, type LegalDocId } from '@bcq/shared';
import { useLegalDoc } from '@/api/me';
import { useMe } from '@/api/onboarding';
import { R } from '@/app/paths';
import { LANG_TAG, currentLang, fmtDate } from '@/i18n';
import { BackButton, PAGE_HEADER_ROW, PAGE_TITLE } from '@/components/PageHeader';

const INK = '#1B3B2B';
const DARK = '#0E2419';
const TABS: [LegalDocId, string][] = [
  ['terms', 'legal_tab_terms'],
  ['privacy', 'legal_tab_privacy'],
];

export default function Legal() {
  const { t } = useTranslation();
  const lang = currentLang();
  const nav = useNavigate();
  const { doc: param } = useParams();
  const [qs] = useSearchParams();
  const me = useMe();
  const doc = LEGAL_DOCS.find((d) => d === param);
  const q = useLegalDoc(doc ?? 'terms', lang, !!doc);
  if (!doc) return <Navigate to="/legal/terms" replace />;

  const full = qs.get('full') === '1';
  const updated = q.data?.effective_date ? t('legal_updated_d', { date: fmtDate(`${q.data.effective_date}T12:00:00+07:00`, { day: 'numeric', month: 'short', year: 'numeric' }, lang) }) : ' ';
  const back = full ? `/legal/${doc}` : me.data ? R.Settings : R.Main;
  const p = doc === 'terms' ? 't' : 'p';

  return (
    <div lang={LANG_TAG[lang]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', background: INK, fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', padding: '16px 16px 26px', gap: 14 }}>
      <div style={PAGE_HEADER_ROW}>
        <BackButton to={back} />
        <h1 style={PAGE_TITLE}>{full && q.data ? q.data.title : t('legal_title')}</h1>
      </div>

      {full ? (
        <FullText d={q.data} updated={updated} loading={q.isPending} />
      ) : (
        <>
          <div role="tablist" style={{ display: 'flex', borderRadius: 18, border: `3px solid ${DARK}`, overflow: 'hidden' }}>
            {TABS.map(([id, key]) => {
              const on = id === doc;
              return (
                <button key={id} type="button" role="tab" aria-selected={on} aria-controls="legal-panel" onClick={() => nav(`/legal/${id}`, { replace: true })} style={{ flex: 1, height: 52, border: 'none', background: on ? '#E8C95A' : 'rgba(247, 242, 230, 0.12)', color: on ? INK : '#F7F2E6', fontWeight: 900, fontSize: 18 }}>
                  {t(key)}
                </button>
              );
            })}
          </div>
          <span style={{ fontWeight: 700, fontSize: 14, lineHeight: '22px', color: '#CFE0D2', whiteSpace: 'pre' }}>{updated}</span>
          <div id="legal-panel" role="tabpanel" aria-label={t('legal_summary')} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[1, 2, 3, 4].map((n) => (
              <section key={n} style={{ background: '#FFFDF8', color: INK, border: `3px solid ${DARK}`, borderRadius: 20, padding: '14px 16px', boxShadow: `0 4px 0 ${DARK}` }}>
                <h2 style={{ margin: '0 0 4px', fontWeight: 900, fontSize: 19, lineHeight: '30px' }}>{t(`legal_${p}${n}_h`)}</h2>
                <p style={{ margin: 0, fontWeight: 600, fontSize: 16, lineHeight: 1.45 }}>{t(`legal_${p}${n}_b`)}</p>
              </section>
            ))}
          </div>
          <Link to={`/legal/${doc}?full=1`} target="_blank" rel="noopener" style={{ marginTop: 'auto', display: 'flex', justifyContent: 'center', alignItems: 'center', height: 58, borderRadius: 20, background: '#FFFDF8', border: `3px solid ${DARK}`, boxShadow: `0 5px 0 ${DARK}`, color: INK, fontWeight: 900, fontSize: 19 }}>
            {t('legal_full')} ↗
          </Link>
        </>
      )}
    </div>
  );
}

function FullText({ d, updated, loading }: { d: LegalDoc | undefined; updated: string; loading: boolean }) {
  const { t } = useTranslation();
  if (!d) return <p style={{ margin: 0, fontWeight: 700, fontSize: 16, color: '#CFE0D2' }}>{loading ? t('me_loading') : t('me_load_failed')}</p>;
  return (
    <article lang={LANG_TAG[d.lang]} style={{ background: '#FFFDF8', color: INK, border: `3px solid ${DARK}`, borderRadius: 20, padding: '16px 18px', boxShadow: `0 4px 0 ${DARK}`, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ fontWeight: 700, fontSize: 16, color: '#55685C' }}>
        {t('legal_version_n', { version: d.version })} {updated}
      </div>
      {d.placeholder ? (
        <p role="note" style={{ margin: 0, padding: '8px 12px', borderRadius: 12, background: '#F6E3B4', fontWeight: 700, fontSize: 16 }}>
          {t('legal_placeholder_note')}
        </p>
      ) : null}
      {d.body
        .split(/\n\s*\n/)
        .filter(Boolean)
        .map((para, i) => (
          <p key={i} style={{ margin: 0, fontWeight: 500, fontSize: 16, lineHeight: 1.6, whiteSpace: 'pre-line' }}>
            {para}
          </p>
        ))}
    </article>
  );
}
