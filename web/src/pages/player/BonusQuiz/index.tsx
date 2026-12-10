// BonusQuiz (/cards/:id/quiz) — design/screens/BonusQuiz.dc.html. One question from the back of the card
// (GET /cards/:id/quiz, never the answer), answered once (POST /cards/:id/quiz {choice}): right → +GP (04 §5, once per
// card) with confetti, wrong → the right answer is shown. Then → map (or back). Already answered / no quiz → the card.
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { QuizAnswerResponse, QuizQuestion } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { useAnswerQuiz, useQuiz } from '@/api/cards';
import { IMG } from '@/assets/manifest';
import { FIXTURE_MODE } from '@/app/env';
import { P, R } from '@/app/paths';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { routeForError } from '../Station/errors';
import { PAGE_TITLE } from '@/components/PageHeader';

const INK = '#1B3B2B';
const ff = "Prompt, 'Noto Sans SC'";
const KEYS = ['common_a', 'bonusquiz_b', 'bonusquiz_c', 'bonusquiz_d'];
const KEY_BG = ['#E8C95A', '#B9D9EA', '#E8B4C8', '#BFE3B4'];
const BIT_COLORS = ['#E8C95A', '#2F7D4A', '#C8553D', '#2B7FAE', '#E8B4C8'];
const BITS = Array.from({ length: 14 }, (_, i) => ({
  x: `${(i * 29) % 370}px`,
  c: BIT_COLORS[i % 5],
  dur: `${3 + (i % 4) * 0.5}s`,
  delay: `${(-(i * 0.4)).toFixed(1)}s`,
}));
/** the player cannot answer this card (anymore): show the card instead */
const GONE = new Set(['QUIZ_ALREADY_ANSWERED', 'QUIZ_NOT_FOUND', 'CARD_NOT_FOUND']);

export default function BonusQuiz() {
  const { id } = useParams();
  const cid = Number(id);
  if (!Number.isInteger(cid) || cid < 1) return <Navigate to={R.ErrNotFound} replace />;
  return <QuizPage id={cid} />;
}

function QuizPage({ id }: { id: number }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [qs] = useSearchParams();
  const lang = currentLang();
  const q = useQuiz(id);
  const answer = useAnswerQuiz(id);
  const [pick, setPick] = useState<number | null>(null);
  const [res, setRes] = useState<QuizAnswerResponse | null>(null);
  // the question as first loaded: answering refreshes ['cards'] and the question then answers 409
  const [quiz, setQuiz] = useState<QuizQuestion | null>(null);
  useEffect(() => {
    if (q.data && !quiz) setQuiz(q.data);
  }, [q.data, quiz]);

  function choose(i: number) {
    if (pick != null || !quiz) return;
    setPick(i);
    answer.mutate(i, {
      onSuccess: (r) => setRes(r),
      onError: (e) => {
        if (isApiError(e) && GONE.has(e.code)) nav(P.card(id), { replace: true });
        else setPick(null); // offline / server error: let the player try again
      },
    });
  }

  // ?pick=<n> (design fixture only): the design shows the state after picking the first choice
  const auto = useRef(false);
  useEffect(() => {
    const p = qs.get('pick');
    if (FIXTURE_MODE && p != null && quiz && !auto.current) {
      auto.current = true;
      choose(Number(p));
    }
  });

  if (!quiz && q.error) {
    if (isApiError(q.error) && GONE.has(q.error.code)) return <Navigate to={P.card(id)} replace />;
    const to = routeForError(q.error);
    if (to && to !== R.ErrOffline) return <Navigate to={to} replace />;
  }

  const right = !!res?.correct;
  const wrong = !!res && !res.correct;

  return (
    <div
      lang={LANG_TAG[lang]}
      style={{
        width: '100%',
        maxWidth: 480,
        margin: '0 auto',
        minHeight: '100dvh',
        boxSizing: 'border-box',
        background: '#F7F2E6',
        fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
        color: INK,
        display: 'flex',
        flexDirection: 'column',
        padding: '18px 18px 26px',
        gap: 14,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {right ? (
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          {BITS.map((b, i) => (
            <span
              key={i}
              style={{
                position: 'absolute',
                top: -20,
                left: b.x,
                width: 10,
                height: 7,
                borderRadius: 2,
                background: b.c,
                animation: `confetti ${b.dur} linear ${b.delay} infinite`,
              }}
            />
          ))}
        </div>
      ) : null}
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 12, minHeight: 48 }}>
        <button
          type="button"
          aria-label={t('common_back_2')}
          onClick={() => (window.history.length > 1 ? nav(-1) : nav(P.card(id)))}
          style={{
            width: 48,
            height: 48,
            padding: 0,
            flexShrink: 0,
            borderRadius: 16,
            background: '#FFFDF8',
            border: `3px solid ${INK}`,
            boxSizing: 'border-box',
            boxShadow: `0 4px 0 ${INK}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: INK,
          }}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <h1 style={PAGE_TITLE}>{t('bonusquiz_bonus')}</h1>
        {quiz ? (
          <span
            style={{
              height: 42,
              padding: '0 14px',
              borderRadius: 999,
              background: '#E8C95A',
              border: `3px solid ${INK}`,
              boxSizing: 'border-box',
              display: 'inline-flex',
              alignItems: 'center',
              fontWeight: 900,
              fontSize: 18,
              whiteSpace: 'nowrap',
            }}
          >
            +{fmtNum(quiz.gp)} GP
          </span>
        ) : null}
      </div>

      <div
        style={{
          position: 'relative',
          background: INK,
          color: '#FFFDF8',
          borderRadius: 26,
          padding: '22px 18px 22px 18px',
          boxShadow: '0 6px 0 #0E2419',
          minHeight: 150,
          display: 'flex',
          alignItems: 'center',
        }}
      >
        <div style={{ fontWeight: 900, fontSize: 27, lineHeight: 1.3, paddingRight: 92 }}>{quiz?.q ?? ''}</div>
        <img
          src={IMG.mascot_cattleya}
          alt={t('common_cattleya')}
          style={{
            position: 'absolute',
            right: -6,
            bottom: -10,
            width: 116,
            height: 130,
            objectFit: 'contain',
            animation: 'bob 2.2s ease-in-out infinite',
          }}
        />
      </div>

      {quiz ? (
        <div
          role="radiogroup"
          aria-label={t('bonusquiz_options')}
          style={{ position: 'relative', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}
        >
          {quiz.choices.map((text, i) => {
            const chosen = pick === i;
            const isAnswer = !!res && res.answer === i;
            const showRight = isAnswer;
            const showWrong = chosen && wrong;
            const lit = showRight || showWrong;
            return (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={chosen}
                disabled={pick != null && !chosen}
                onClick={() => choose(i)}
                style={{
                  position: 'relative',
                  height: 112,
                  borderRadius: 22,
                  border: `3px solid ${INK}`,
                  background: showRight ? '#2F7D4A' : showWrong ? '#C8553D' : chosen ? '#F6EDCF' : '#FFFDF8',
                  boxShadow: `0 6px 0 ${INK}`,
                  fontFamily: ff,
                  color: lit ? '#FFFFFF' : INK,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  animation:
                    chosen && res
                      ? res.correct
                        ? 'win 1s ease-in-out infinite'
                        : 'shake__BonusQuiz .5s ease-in-out both'
                      : 'none',
                  opacity: 1,
                }}
              >
                <span
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: '50%',
                    background: KEY_BG[i % 4],
                    border: `3px solid ${INK}`,
                    color: INK,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 900,
                    fontSize: 17,
                  }}
                >
                  {t(KEYS[i % 4])}
                </span>
                <span style={{ fontWeight: 900, fontSize: 22 }}>{text}</span>
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    right: -10,
                    top: -10,
                    width: 40,
                    height: 40,
                    borderRadius: '50%',
                    background: '#FFFDF8',
                    border: `3px solid ${INK}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 900,
                    fontSize: 22,
                    color: isAnswer ? '#2F7D4A' : '#A63E2A',
                    opacity: lit ? 1 : 0,
                    animation: lit ? 'pop .5s cubic-bezier(.3,1.6,.5,1) both' : 'none',
                  }}
                >
                  {isAnswer ? '✓' : '✗'}
                </span>
              </button>
            );
          })}
        </div>
      ) : q.error ? (
        <button
          type="button"
          onClick={() => q.refetch()}
          style={{
            alignSelf: 'center',
            height: 56,
            padding: '0 24px',
            borderRadius: 18,
            border: `3px solid ${INK}`,
            boxShadow: `0 4px 0 ${INK}`,
            background: '#FFFDF8',
            color: INK,
            fontFamily: ff,
            fontWeight: 900,
            fontSize: 18,
          }}
        >
          {t('common_try_again')}
        </button>
      ) : null}

      {right ? (
        <div
          role="status"
          style={{
            position: 'relative',
            textAlign: 'center',
            fontWeight: 900,
            fontSize: 30,
            color: '#2F7D4A',
            animation: 'pop .5s cubic-bezier(.3, 1.6, .5, 1) both',
          }}
        >
          {t('bonusquiz_correct_gp', { gp: fmtNum(res!.gp_awarded) })}
        </div>
      ) : null}
      {wrong && quiz ? (
        <div
          role="status"
          style={{
            position: 'relative',
            textAlign: 'center',
            fontWeight: 900,
            fontSize: 26,
            color: '#A63E2A',
            animation: 'pop .5s cubic-bezier(.3, 1.6, .5, 1) both',
          }}
        >
          {t('bonusquiz_so_close_it_is', { answer: quiz.choices[res!.answer] ?? '' })}
        </div>
      ) : null}

      <Link
        to={R.MapScreen}
        style={{
          position: 'relative',
          overflow: 'hidden',
          marginTop: 'auto',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          height: 68,
          borderRadius: 22,
          background: '#2F7D4A',
          border: `3px solid ${INK}`,
          boxShadow: `0 7px 0 ${INK}`,
          color: '#FFFFFF',
          fontWeight: 900,
          fontSize: 26,
          textShadow: '0 2px 0 #1B5A33',
          textDecoration: 'none',
          animation: 'pulse 1.6s ease-in-out infinite',
        }}
      >
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            width: '40%',
            background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent)',
            animation: 'shine 2.6s ease-in-out infinite',
          }}
        />
        {t('common_map')}
      </Link>
    </div>
  );
}
