import { useId, useRef, useState, type CSSProperties } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { RunReviewResult, RunReviewState } from '@bcq/shared';
import { R } from '@/app/paths';
import { currentLang, fmtNum, LANG_TAG } from '@/i18n';
import { isApiError } from '@/api/client';
import { useRunPageId } from '@/api/run';
import { useRunReview, useSendReview } from '@/api/review';
import {
  buttonGreen,
  cream,
  creamA,
  forest,
  forestGround,
  gold,
  goldDeep,
  goldPill,
  lineOnCream,
  mutedOnCream,
  primaryButton,
  saleRed,
  secondaryButton,
} from '@/theme/themeA';
import { gameTitle } from '../Station/stationContent';

const FONT = "Prompt, 'Noto Sans SC', sans-serif";
const MAX = 500;

const root: CSSProperties = {
  width: '100%',
  maxWidth: 480,
  margin: '0 auto',
  minHeight: '100dvh',
  boxSizing: 'border-box',
  ...forestGround,
  fontFamily: FONT,
  color: cream,
  display: 'flex',
  flexDirection: 'column',
  padding: '28px 18px 26px',
  gap: 16,
};

const card: CSSProperties = {
  background: cream,
  color: forest,
  borderRadius: 24,
  padding: '18px 16px',
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
};

const question: CSSProperties = { margin: 0, fontWeight: 800, fontSize: 20, lineHeight: 1.6 };

const bigBtn = (base: CSSProperties): CSSProperties => ({
  ...base,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: '100%',
  fontFamily: FONT,
  fontSize: 20,
  textDecoration: 'none',
  cursor: 'pointer',
});

const retryable = (e: unknown) =>
  !isApiError(e) || e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500;

type SendError = 'retry' | 'fav' | 'closed';

const SEND_ERROR_KEY: Record<SendError, string> = {
  retry: 'runreview_error',
  fav: 'runreview_error_fav',
  closed: 'runreview_error_closed',
};

function NotReady({ why }: { why: boolean }) {
  const { t } = useTranslation();
  const lang = currentLang();
  return (
    <div lang={LANG_TAG[lang]} style={{ ...root, justifyContent: 'center', textAlign: 'center' }}>
      <h1 style={{ margin: 0, fontWeight: 800, fontSize: 28, lineHeight: 1.4, color: gold }}>
        {t('runreview_not_ready')}
      </h1>
      {why ? (
        <p style={{ margin: 0, fontSize: 18, lineHeight: 1.6, color: creamA(0.9) }}>{t('runreview_not_ready_sub')}</p>
      ) : null}
      <Link to={R.MapScreen} style={{ ...bigBtn(primaryButton), marginTop: 12 }}>
        {t('common_back_to_map')}
      </Link>
    </div>
  );
}

export default function RunReview() {
  const { t } = useTranslation();
  const page = useRunPageId();
  const review = useRunReview(page.id);
  const lang = currentLang();

  if (page.missing) return <Navigate to={R.MapScreen} replace />;
  const s = review.data;
  if (!s && review.isError && !retryable(review.error)) return <NotReady why={false} />;
  if (!s || !page.id) {
    return (
      <div lang={LANG_TAG[lang]} style={{ ...root, justifyContent: 'center', alignItems: 'center' }}>
        {review.isError ? (
          <>
            <p role="alert" style={{ margin: 0, fontWeight: 800, fontSize: 20, textAlign: 'center' }}>
              {t('statusscreen_something_went_wrong')}
            </p>
            <button
              type="button"
              onClick={() => review.refetch()}
              style={{ ...bigBtn(secondaryButton), width: 'auto', padding: '0 24px' }}
            >
              {t('common_try_again')}
            </button>
          </>
        ) : (
          <>
            <span
              aria-hidden="true"
              style={{
                width: 56,
                height: 56,
                borderRadius: '50%',
                border: `6px solid ${creamA(0.2)}`,
                borderTopColor: gold,
                animation: 'spin 1s linear infinite',
              }}
            />
            <p role="status" style={{ margin: 0, fontWeight: 800, fontSize: 20 }}>
              {t('runreview_loading')}
            </p>
          </>
        )}
      </div>
    );
  }
  return <ReviewForm runId={page.id} s={s} />;
}

function ReviewForm({ runId, s }: { runId: number; s: RunReviewState }) {
  const { t } = useTranslation();
  const lang = currentLang();
  const nav = useNavigate();
  const loc = useLocation();
  const send = useSendReview(runId);
  const commentId = useId();
  const hintId = useId();
  const [stars, setStars] = useState(0);
  const [fav, setFav] = useState<number | null>(null);
  const [comment, setComment] = useState('');
  const [result, setResult] = useState<RunReviewResult | 'done' | null>(s.reviewed ? 'done' : null);
  const lock = useRef(false);
  const [locked, setLocked] = useState(false);
  const [sendError, setSendError] = useState<SendError | null>(null);

  if (result) return <Thanks result={result} />;
  if (!s.can_review) return <NotReady why />;

  function submit() {
    if (!stars || lock.current) return;
    lock.current = true;
    setLocked(true);
    setSendError(null);
    const text = comment.trim();
    send.mutate(
      { stars, fav_station_id: fav, comment: text ? text : null },
      {
        onSuccess: (r) => setResult(r),
        onError: (e) => {
          if (isApiError(e, 'ALREADY_REVIEWED')) return setResult('done');
          if (isApiError(e, 'FAV_STATION_NOT_PLAYED')) {
            setFav(null);
            setSendError('fav');
          } else if (retryable(e)) setSendError('retry');
          else return setSendError('closed');
          lock.current = false;
          setLocked(false);
        },
      },
    );
  }

  function skip() {
    if (loc.key === 'default') nav(R.MapScreen, { replace: true });
    else nav(-1);
  }

  return (
    <div lang={LANG_TAG[lang]} style={root}>
      <header style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 4 }}>
        <h1 style={{ margin: 0, fontWeight: 800, fontSize: 30, lineHeight: 1.4, color: gold }}>
          {t('runreview_title')}
        </h1>
        <p style={{ margin: 0, fontSize: 17, lineHeight: 1.6, color: creamA(0.9) }}>
          {t('runreview_sub', { gp: fmtNum(s.gp, lang) })}
        </p>
      </header>

      <section style={card} aria-labelledby={`${commentId}-stars`}>
        <h2 id={`${commentId}-stars`} style={question}>
          {t('runreview_stars_q')}
        </h2>
        <div
          role="radiogroup"
          aria-labelledby={`${commentId}-stars`}
          style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={stars === n}
              aria-label={`${n} ${t('runreview_star_unit')}`}
              onClick={() => setStars(n)}
              style={{
                flex: '1 1 0',
                height: 60,
                border: 0,
                borderRadius: 16,
                background: 'transparent',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                padding: 0,
              }}
            >
              <svg width="48" height="48" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1L12 2z"
                  fill={n <= stars ? gold : 'none'}
                  stroke={n <= stars ? goldDeep : lineOnCream}
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                  style={{ transition: 'fill 150ms, stroke 150ms' }}
                />
              </svg>
            </button>
          ))}
        </div>
      </section>

      {s.stations.length ? (
        <section style={card} aria-labelledby={`${commentId}-fav`}>
          <h2 id={`${commentId}-fav`} style={question}>
            {t('runreview_fav_q')}
          </h2>
          <div
            role="radiogroup"
            aria-labelledby={`${commentId}-fav`}
            style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}
          >
            {s.stations.map((st) => {
              const on = fav === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setFav(on ? null : st.id)}
                  style={{
                    minHeight: 48,
                    padding: '6px 16px',
                    borderRadius: 999,
                    border: `2px solid ${on ? buttonGreen : lineOnCream}`,
                    background: on ? buttonGreen : cream,
                    color: on ? cream : forest,
                    fontFamily: FONT,
                    fontWeight: 700,
                    fontSize: 16,
                    lineHeight: 1.6,
                    cursor: 'pointer',
                    transition: 'background-color 150ms, color 150ms, border-color 150ms',
                  }}
                >
                  {gameTitle((k) => t(k), lang, st.game, st.title)}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      <section style={card}>
        <label htmlFor={commentId} style={question}>
          {t('runreview_comment_q')}
        </label>
        <textarea
          id={commentId}
          value={comment}
          maxLength={MAX}
          rows={3}
          aria-describedby={hintId}
          onChange={(e) => setComment(e.target.value)}
          style={{
            width: '100%',
            boxSizing: 'border-box',
            minHeight: 96,
            borderRadius: 14,
            border: `2px solid ${goldDeep}`,
            background: cream,
            color: forest,
            padding: '10px 14px',
            fontFamily: FONT,
            fontSize: 16,
            lineHeight: 1.6,
            resize: 'vertical',
          }}
        />
        <div
          id={hintId}
          style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 15, color: mutedOnCream }}
        >
          <span>{t('runreview_comment_hint')}</span>
          <span style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{`${comment.length}/${MAX}`}</span>
        </div>
      </section>

      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 4 }}>
        <p
          role="alert"
          style={{ margin: 0, minHeight: 28, fontWeight: 700, fontSize: 16, lineHeight: 1.6, textAlign: 'center' }}
        >
          {sendError ? (
            <span style={{ ...goldPill, borderColor: saleRed, color: saleRed, borderRadius: 999, padding: '2px 12px' }}>
              {t(SEND_ERROR_KEY[sendError])}
            </span>
          ) : null}
        </p>
        <button
          type="button"
          onClick={submit}
          disabled={!stars || locked}
          aria-busy={locked && sendError !== 'closed'}
          style={{ ...bigBtn(primaryButton), opacity: !stars || locked ? 0.5 : 1 }}
        >
          {t('runreview_send')}
        </button>
        <button type="button" onClick={skip} style={bigBtn(secondaryButton)}>
          {t('runreview_skip')}
        </button>
      </div>
    </div>
  );
}

function Thanks({ result }: { result: RunReviewResult | 'done' }) {
  const { t } = useTranslation();
  const lang = currentLang();
  return (
    <div lang={LANG_TAG[lang]} style={{ ...root, justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
      <h1 style={{ margin: 0, fontWeight: 800, fontSize: 30, lineHeight: 1.4, color: gold }}>
        {t('runreview_thanks')}
      </h1>
      <p style={{ margin: 0, fontSize: 18, lineHeight: 1.6, color: creamA(0.9) }}>{t('runreview_thanks_sub')}</p>
      {result !== 'done' ? (
        <div
          style={{
            ...goldPill,
            borderRadius: 20,
            padding: '10px 24px',
            color: forest,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
          }}
        >
          <span style={{ fontWeight: 800, fontSize: 32, fontVariantNumeric: 'tabular-nums' }}>
            {`+${fmtNum(result.gp_added, lang)} GP`}
          </span>
          <span style={{ fontWeight: 700, fontSize: 16, color: mutedOnCream, fontVariantNumeric: 'tabular-nums' }}>
            {t('runreview_balance', { gp: fmtNum(result.balance, lang) })}
          </span>
        </div>
      ) : null}
      <Link to={R.MapScreen} style={{ ...bigBtn(primaryButton), marginTop: 12 }}>
        {t('common_back_to_map')}
      </Link>
    </div>
  );
}
