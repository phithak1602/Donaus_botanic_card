// Fallback (any station) · ควิซพฤกษ์ 10 ข้อ (design/screens/FBQuiz.dc.html): one question at a time from the card
// bonus-quiz bank, tap one of 3–4 answers (keys 1–4 work too). Medium/hard give each question its own countdown.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { Countdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticBad, hapticGood } from '../_shared/haptics';
import type { GameProps } from '../_shared/mountReact';
import {
  answer,
  bankFromPlant,
  configFor,
  designQuiz,
  dots,
  emptyState,
  isDone,
  isRevealed,
  makeQuiz,
  next,
  resultOf,
  shownScore,
  type QuizState,
} from './logic';
import { MASCOT } from './assets';

/** how long the right answer stays on screen before the next question */
const REVEAL_MS = 1100;
const DOT: Record<string, string> = { right: '#6FBF73', wrong: '#C8553D', current: '#E8C95A', todo: 'rgba(247,242,230,0.15)' };
const plusText: CSSProperties = { position: 'absolute', fontWeight: 900, fontSize: 30, color: '#E8C95A', textShadow: '0 3px 0 #1B3B2B, 2px 0 0 #1B3B2B, -2px 0 0 #1B3B2B', pointerEvents: 'none' };

export function FbQuizGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const cfg = useMemo(() => configFor(p.params), [p.params]);
  const seed = useRef(p.seed ?? Math.floor(Math.random() * 1e9));
  const [play] = useState(() => (design ? designQuiz() : { quiz: makeQuiz(bankFromPlant(p.plant), cfg, seed.current), st: emptyState() }));
  const quiz = play.quiz;
  // design: medium settings (20 s per question), 0:12 left
  const each = design ? 20 : cfg.secondsEach;
  const [st, setSt] = useState<QuizState>(play.st);
  const stRef = useRef(st);
  stRef.current = st;
  const total = useRef(new Countdown(Number.MAX_SAFE_INTEGER));
  const qClock = useRef(new Countdown((each ?? 0) * 1000));
  const [left, setLeft] = useState(design ? 12 : (each ?? 0));
  const [elapsed, setElapsed] = useState(0);
  const [plus, setPlus] = useState(design ? 0 : -1);
  const ended = useRef(false);
  const alive = useRef(true);
  const digest = useRef(new EventDigest());

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const finish = () => {
    if (ended.current || !alive.current || design) return;
    ended.current = true;
    total.current.pause();
    p.onEnd(resultOf(stRef.current, quiz, total.current.elapsedMs(), digest.current.digest()));
  };

  const pick = (i: number | null) => {
    if (design || p.paused || ended.current) return;
    const cur = stRef.current;
    if (isRevealed(cur) || isDone(cur, quiz)) return;
    if (i != null) digest.current.tap();
    const r = answer(cur, quiz, i);
    stRef.current = r.st;
    setSt(r.st);
    qClock.current.pause();
    if (r.correct) {
      hapticGood();
      digest.current.add('right');
      setPlus(i!);
    } else {
      hapticBad();
      digest.current.add(i == null ? 'timeouts' : 'wrong');
    }
  };

  // clocks: the whole quiz (duration) and the question on screen; both stop while paused
  const revealed = isRevealed(st);
  const running = !design && !p.paused && !ended.current && !isDone(st, quiz);
  useEffect(() => {
    if (!running) {
      total.current.pause();
      qClock.current.pause();
      return;
    }
    total.current.start();
    if (!revealed) qClock.current.start();
    const iv = setInterval(() => {
      setElapsed(total.current.elapsedMs() / 1000);
      if (each == null || revealed) return;
      const s = qClock.current.leftMs() / 1000;
      setLeft(s);
      if (s <= 0) pick(null);
    }, 200);
    return () => clearInterval(iv);
  }, [running, revealed]);

  // after the reveal: next question (or the end); the wait pauses with the game
  useEffect(() => {
    if (design || !revealed || p.paused || ended.current) return;
    const id = setTimeout(() => {
      if (!alive.current) return;
      const n = next(stRef.current, quiz);
      stRef.current = n;
      setSt(n);
      setPlus(-1);
      qClock.current = new Countdown((each ?? 0) * 1000);
      setLeft(each ?? 0);
      if (isDone(n, quiz)) finish();
    }, REVEAL_MS);
    return () => clearTimeout(id);
  }, [revealed, p.paused, st.cur]);

  // keyboard: 1–4 pick an answer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      const q = quiz[stRef.current.cur];
      if (!q || !Number.isInteger(n) || n < 1 || n > q.choices.length) return;
      pick(n - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const qi = Math.min(st.cur, quiz.length - 1);
  const q = quiz[qi];
  const tx = (s: string) => (q.i18n ? t(s) : s);
  const chosen = revealed ? st.answers[st.cur] : undefined;
  const ds = dots(st, quiz);
  const timeFrac = each ? Math.min(1, Math.max(0, 1 - left / each)) : 0;
  const urgent = !design && each != null && !revealed && left <= 5;
  const cols = q.choices.length;

  return (
    <div lang={{ th: 'th', en: 'en', zh: 'zh-Hans' }[p.lang] ?? 'th'} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: 0, gap: 0 }}>
      <GameHUD
        score={`${shownScore(st, quiz)}/${quiz.length}`}
        time={fmtClock(each != null ? left : elapsed)}
        extra={t('fbquiz_q_n', { n: qi + 1 })}
        icon="star"
        urgent={urgent}
        onPause={p.onPause}
      />
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', paddingBottom: 8 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', height: 38, padding: '0 14px', borderRadius: 999, background: 'rgba(247, 242, 230, 0.14)', color: '#F7F2E6', border: '3px solid #0E2419', fontWeight: 900, fontSize: 14 }}>
          {t('fbquiz_backup_game_all_stations')}
        </span>
      </div>
      <div role="img" aria-label={t('fbquiz_progress_question_n_of_total', { n: qi + 1, total: quiz.length })} style={{ position: 'relative', margin: '0 12px', display: 'flex', gap: 4 }}>
        {ds.map((d, i) => (
          <span key={i} data-testid={`fbquiz-dot-${d}`} style={{ flex: 1, height: 12, borderRadius: 999, border: '2px solid #0E2419', background: DOT[d] }} />
        ))}
      </div>
      <div style={{ position: 'relative', flex: 1, margin: 12, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ position: 'relative', background: '#FFFDF8', color: '#1B3B2B', border: '3px solid #0E2419', borderRadius: 26, boxShadow: '0 6px 0 #0E2419', padding: 18, display: 'flex', gap: 12, alignItems: 'center' }}>
          <img src={MASCOT} alt="" aria-hidden="true" style={{ height: 90, objectFit: 'contain', animation: 'bob 2.2s ease-in-out infinite' }} />
          <span key={qi} role="heading" aria-level={2} data-testid="fbquiz-question" style={{ fontWeight: 900, fontSize: 24, lineHeight: 1.25 }}>
            {tx(q.q)}
          </span>
        </div>
        <div aria-hidden="true" style={{ height: 10, borderRadius: 999, background: 'rgba(247, 242, 230, 0.15)', overflow: 'hidden', visibility: each ? 'visible' : 'hidden' }}>
          <span style={{ display: 'block', width: `${(timeFrac * 100).toFixed(1)}%`, height: '100%', background: urgent ? '#C8553D' : '#E8C95A', transition: 'width .2s linear' }} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          {q.choices.map((c, i) => {
            const right = revealed && i === q.answer;
            const wrongPick = revealed && i === chosen && i !== q.answer;
            const dim = revealed && !right && !wrongPick;
            return (
              <button
                key={`${qi}-${i}`}
                type="button"
                data-testid={`fbquiz-choice-${i}`}
                aria-pressed={revealed && i === chosen}
                aria-label={right ? `${tx(c)} ✓` : wrongPick ? `${tx(c)} ✗` : tx(c)}
                disabled={revealed && !design}
                onClick={() => pick(i)}
                style={{
                  position: 'relative',
                  height: 128,
                  gridColumn: cols === 3 && i === 2 ? '1 / span 2' : undefined,
                  borderRadius: 22,
                  border: '3px solid #0E2419',
                  background: right ? '#2F7D4A' : wrongPick ? '#C8553D' : '#FFFDF8',
                  boxShadow: '0 6px 0 #0E2419',
                  color: right || wrongPick ? '#FFFFFF' : '#1B3B2B',
                  fontWeight: 900,
                  fontSize: 22,
                  lineHeight: 1.2,
                  padding: '0 10px',
                  overflowWrap: 'anywhere',
                  animation: right ? 'beat .8s ease-in-out infinite' : wrongPick ? 'shake .5s ease-in-out both' : 'none',
                  opacity: dim ? 0.55 : 1,
                }}
              >
                {tx(c)}
                {right ? (
                  <span aria-hidden="true" style={{ position: 'absolute', right: -8, top: -10, width: 40, height: 40, borderRadius: '50%', background: '#E8C95A', border: '3px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'pop .4s ease-out both' }}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="4" strokeLinecap="round">
                      <path d="M5 12l5 5 9-10" />
                    </svg>
                  </span>
                ) : null}
                {!design && right && plus === i ? (
                  <span aria-hidden="true" style={{ ...plusText, left: 'calc(50% - 16px)', top: 8, animation: 'floatup 1.1s ease-out both' }}>
                    +1
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
        {design ? (
          <span aria-hidden="true" style={{ ...plusText, left: 250, top: 300, animation: 'floatup 1.6s ease-out 0s infinite' }}>
            +1
          </span>
        ) : null}
      </div>
      <div style={{ padding: '12px 14px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontWeight: 800, fontSize: 18 }}>
          <span style={{ width: 48, height: 48, flexShrink: 0, boxSizing: 'border-box', borderRadius: '50%', background: '#FFFDF8', border: '3px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'tap 1s ease-in-out infinite' }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M9 11V5a2 2 0 0 1 4 0v6M13 10a2 2 0 0 1 4 0v3a7 7 0 0 1-7 7c-3 0-4-2-6-5l-1-2a2 2 0 0 1 3-2l2 2" />
            </svg>
          </span>
          {t('fbquiz_tap_an_answer')}
        </span>
        <button
          type="button"
          onClick={finish}
          style={{ boxSizing: 'content-box', height: 48, flexShrink: 0, padding: '0 16px', borderRadius: 14, background: '#E8C95A', border: '3px solid #0E2419', boxShadow: '0 4px 0 #0E2419', color: '#1B3B2B', display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 16 }}
        >
          {t('common_result')}
        </button>
      </div>
    </div>
  );
}
