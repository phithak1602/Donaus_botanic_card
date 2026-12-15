// DuelMatch (/duel/play/:matchId) — one live match, drawn as the design states DuelPick (10-s pick), DuelReveal
// (3-2-1), DuelArena (turn result) and DuelSuddenDeath (tiebreak intro). The server owns the match
// (shared/src/api-duel.ts): this page only shows what Socket.IO /duel says and sends picks / stickers / leave.
// On mount and after every reconnect it asks match:state (full snapshot). Countdowns use the server clock
// (deadline − server_now). match:end → /duel/play/:id/result with the end event + turns as navigation state.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { playSound } from '@/games/_shared/sound';
import {
  DUEL_C2S,
  DUEL_S2C,
  type DuelErrorCode,
  type DuelHandCard,
  type DuelTurnView,
  type MatchEndEvent,
  type MatchStartEvent,
  type MatchStateSnapshot,
  type OpponentPresenceEvent,
  type PickAck,
  type StickerEvent,
  type SuddenDeathEvent,
  type TurnLockedEvent,
  type TurnRevealEvent,
  type TurnStartEvent,
} from '@bcq/shared';
import { P, R } from '@/app/paths';
import { LANG_TAG, currentLang } from '@/i18n';
import { useMe } from '@/api/onboarding';
import { clockOffset, toLocal, useDuelEvent, useDuelSocket } from '@/api/duelSocket';
import { buttonGreen, cream, dangerButton, forest, forestA, gold, goldDeep, goldPill, goldRim, primaryButton, purple } from '@/theme/themeA';
import { FONT, ScoreHeader, clearFocusRing, focusRingOnCream, shortName, opponentName, useNow } from './ui';
import { PickView, type PickTurn } from './PickView';
import { RevealView } from './RevealView';
import { ArenaView } from './ArenaView';
import { SuddenView } from './SuddenView';
import { DemoSlot } from '@/demo';

type View = 'loading' | 'pick' | 'reveal' | 'arena' | 'sudden';

export interface Bubble {
  key: number;
  sticker_id: number;
  from: 'you' | 'opponent';
}

/** what DuelOutcome gets through navigation state */
export interface DuelOutcomeState {
  end: MatchEndEvent;
  turns: DuelTurnView[];
  mode: MatchStartEvent['mode'];
  bot_level: MatchStartEvent['bot_level'];
  opponent: MatchStartEvent['opponent'];
  /** settings duel.bonus_pct (DuelLose tip) */
  bonus_pct: number | null;
}

const strongestFree = (hand: DuelHandCard[], allowed: (i: number) => boolean) =>
  hand
    .map((c, i) => ({ c, i }))
    .filter(({ i }) => allowed(i))
    .sort((a, b) => b.c.atk - a.c.atk || a.i - b.i)[0]?.i ?? null;

export default function DuelMatch() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { matchId: param } = useParams();
  const { conn, emit } = useDuelSocket();
  const me = useMe();
  const lang = currentLang();
  const now = useNow(200);

  const idRef = useRef(Number(param));
  const offRef = useRef(0);
  const [info, setInfo] = useState<MatchStartEvent | null>(null);
  const [hand, setHand] = useState<DuelHandCard[]>([]);
  const [score, setScore] = useState({ you: 0, opponent: 0 });
  const turnsRef = useRef<DuelTurnView[]>([]);
  const [turns, setTurnsState] = useState<DuelTurnView[]>([]);
  const [view, setViewState] = useState<View>('loading');
  const viewRef = useRef<View>('loading');
  const [turn, setTurn] = useState<PickTurn | null>(null);
  const [locked, setLocked] = useState<{ no: number; sudden: boolean; revealAt: number | null; youRandom: boolean } | null>(null);
  const [reveal, setReveal] = useState<TurnRevealEvent | null>(null);
  const revealRef = useRef<TurnRevealEvent | null>(null);
  const [sudden, setSudden] = useState<{ round: number; startsAt: number | null } | null>(null);
  const [grace, setGrace] = useState<number | null>(null);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const queuedRef = useRef<number | null>(null);
  const [queued, setQueuedState] = useState<number | null>(null);
  const [stickerUntil, setStickerUntil] = useState(0);
  const [problem, setProblem] = useState<'offline' | null>(null);
  const [askLeave, setAskLeave] = useState(false);
  const endedRef = useRef(false);
  const allowLeave = useRef(false);
  const bubbleKey = useRef(0);

  const setView = (v: View) => {
    viewRef.current = v;
    setViewState(v);
  };
  const setTurns = (list: DuelTurnView[]) => {
    turnsRef.current = list;
    setTurnsState(list);
  };
  const setQueued = (slot: number | null) => {
    queuedRef.current = slot;
    setQueuedState(slot);
  };
  const ours = (e: { match_id?: number } | null | undefined) => !!e && (!Number.isFinite(idRef.current) || e.match_id == null || e.match_id === idRef.current);

  const leaveTo = useCallback(
    (to: string, state?: unknown) => {
      allowLeave.current = true;
      nav(to, { replace: true, state });
    },
    [nav],
  );

  const failed = useCallback(
    (error: DuelErrorCode | 'TIMEOUT' | 'OFFLINE', otherMatch?: number) => {
      if (error === 'NO_SESSION') return leaveTo(R.Login);
      if (error === 'TIMEOUT' || error === 'OFFLINE') return setProblem('offline');
      if (error === 'MATCH_NOT_ACTIVE' || error === 'NOT_IN_MATCH') {
        if (otherMatch && otherMatch !== idRef.current) return leaveTo(P.duel(otherMatch));
        if (!endedRef.current) leaveTo(Number.isFinite(idRef.current) ? P.duelResult(idRef.current) : R.DuelLobby, { from_match: true });
        return;
      }
      if (error === 'VALIDATION') leaveTo(R.DuelLobby);
    },
    [leaveTo],
  );

  // ── snapshot ──────────────────────────────────────────────────────────────────────────
  const apply = useCallback((s: MatchStateSnapshot) => {
    const off = clockOffset(s.server_now);
    offRef.current = off;
    idRef.current = s.match_id;
    setInfo(s);
    setHand(s.hand);
    setScore(s.score);
    setTurns(s.turns);
    setGrace(s.opponent_connected ? null : -1);
    setProblem(null);
    const tu = s.turn;
    if (s.phase === 'finished') {
      if (!endedRef.current) leaveTo(P.duelResult(s.match_id));
      return;
    }
    if (s.phase === 'pick' && tu) {
      setTurn({ no: tu.no, sudden: tu.sudden_death, deadline: toLocal(tu.deadline, off), pickable: tu.pickable, youPicked: tu.you_picked, oppPicked: tu.opponent_picked });
      setSel((cur) => (tu.you_picked != null ? tu.you_picked : cur != null && tu.pickable.includes(cur) ? cur : strongestFree(s.hand, (i) => tu.pickable.includes(i))));
      setView('pick');
      return;
    }
    if (s.phase === 'locked' && tu) {
      setLocked({ no: tu.no, sudden: tu.sudden_death, revealAt: toLocal(tu.reveal_at, off), youRandom: false });
      setView('reveal');
      return;
    }
    const last = s.turns[s.turns.length - 1];
    if (last) {
      const r: TurnRevealEvent = {
        ...last,
        match_id: s.match_id,
        score: s.score,
        history: s.turns.map((x) => ({ no: x.no, result: x.result })),
        hand: s.hand,
        match_over: false,
        next_at: null,
      };
      revealRef.current = r;
      setReveal(r);
      setSel(strongestFree(s.hand, (i) => !s.hand[i].used));
      if (viewRef.current !== 'sudden') setView('arena');
    } else setView('pick');
  }, [leaveTo]);

  const refresh = useCallback(async () => {
    const r = await emit<MatchStateSnapshot>(DUEL_C2S.state, { match_id: idRef.current });
    if (r.ok) apply(r);
    else failed(r.error, r.match_id);
  }, [emit, apply, failed]);

  // on mount (socket already up) and after every reconnect: the full snapshot
  useEffect(() => {
    if (conn === 'no_session') leaveTo(R.Login);
    if (conn === 'reconnecting') setProblem(null);
    if (conn === 'connected') void refresh();
  }, [conn]);

  // ── picking ───────────────────────────────────────────────────────────────────────────
  const sendPick = useCallback(
    async (slot: number) => {
      const r = await emit<PickAck>(DUEL_C2S.pick, { match_id: idRef.current, slot });
      if (r.ok) setTurn((tu) => (tu && tu.no === r.no ? { ...tu, youPicked: r.slot } : tu));
      else if (r.error === 'TIMEOUT' || r.error === 'OFFLINE') setProblem('offline');
      else if (r.error !== 'ALREADY_PICKED') void refresh();
    },
    [emit, refresh],
  );

  /** "ลงการ์ด!": now when the turn is open, else queued for the next turn:start */
  const play = (slot: number) => {
    const open = turn && turn.deadline != null && turn.no > turnsRef.current.length && turn.youPicked == null && viewRef.current === 'pick';
    if (open) void sendPick(slot);
    else setQueued(slot);
  };

  // ── server events ─────────────────────────────────────────────────────────────────────
  useDuelEvent<MatchStartEvent>(DUEL_S2C.start, (e) => {
    if (e.match_id !== idRef.current && Number.isFinite(idRef.current)) return;
    setInfo(e);
    setHand(e.hand);
  });

  useDuelEvent<TurnStartEvent>(DUEL_S2C.turnStart, (e) => {
    if (!ours(e)) return;
    const off = clockOffset(e.server_now);
    offRef.current = off;
    setScore(e.score);
    setTurn((prev) => ({
      no: e.no,
      sudden: e.sudden_death,
      deadline: toLocal(e.deadline, off),
      pickable: e.pickable,
      youPicked: prev && prev.no === e.no ? prev.youPicked : null,
      oppPicked: prev && prev.no === e.no ? prev.oppPicked : false,
    }));
    const q = queuedRef.current;
    setQueued(null);
    setSel((cur) => (q != null && e.pickable.includes(q) ? q : cur != null && e.pickable.includes(cur) ? cur : strongestFree(hand, (i) => e.pickable.includes(i))));
    setView('pick');
    playSound('nav');
    if (q != null && e.pickable.includes(q)) void sendPick(q);
  });

  useDuelEvent<{ match_id: number; no: number; slot: number }>(DUEL_S2C.picked, (e) => {
    if (!ours(e)) return;
    setTurn((tu) => (tu && tu.no === e.no ? { ...tu, youPicked: e.slot } : tu));
    setSel(e.slot);
  });

  useDuelEvent<{ match_id: number; no: number }>(DUEL_S2C.opponentPicked, (e) => {
    if (!ours(e)) return;
    setTurn((tu) => (tu && tu.no === e.no ? { ...tu, oppPicked: true } : tu));
  });

  useDuelEvent<TurnLockedEvent>(DUEL_S2C.locked, (e) => {
    if (!ours(e)) return;
    const off = clockOffset(e.server_now);
    offRef.current = off;
    setLocked({ no: e.no, sudden: turn?.no === e.no ? turn.sudden : false, revealAt: toLocal(e.reveal_at, off), youRandom: e.you_random });
    setView('reveal');
  });

  useDuelEvent<TurnRevealEvent>(DUEL_S2C.reveal, (e) => {
    if (!ours(e)) return;
    revealRef.current = e;
    setReveal(e);
    setScore(e.score);
    setHand(e.hand);
    setTurns([...turnsRef.current.filter((x) => x.no !== e.no), e].sort((a, b) => a.no - b.no));
    // the blow, then how the turn went
    playSound('hit');
    window.setTimeout(() => playSound(e.result === 'win' ? 'good' : e.result === 'lose' ? 'bad' : 'tap'), 260);
    setQueued(null);
    setSel(strongestFree(e.hand, (i) => !e.hand[i].used));
    setView('arena');
  });

  useDuelEvent<SuddenDeathEvent>(DUEL_S2C.suddenDeath, (e) => {
    if (!ours(e)) return;
    setScore(e.score);
    setSudden({ round: e.round, startsAt: toLocal(e.starts_at, offRef.current) });
    playSound('count');
    setSel(strongestFree(hand, () => true));
    setView('sudden');
  });

  useDuelEvent<MatchEndEvent>(DUEL_S2C.end, (e) => {
    if (!ours(e)) return;
    endedRef.current = true;
    const state: DuelOutcomeState = {
      end: e,
      turns: turnsRef.current,
      mode: info?.mode ?? 'friend',
      bot_level: info?.bot_level ?? null,
      opponent: info?.opponent ?? { nickname: null, is_bot: e.is_bot, bot_level: null, mascot: null, deck_atk: 0 },
      bonus_pct: info?.rules.bonus_pct ?? null,
    };
    // practice against a bot that the player left: called off, nothing to show (owner, 2026-12-08)
    if (e.reason === 'abandoned' && e.is_bot) return leaveTo(R.DuelLobby);
    // the last turn's result stays on screen a moment (forfeits / disconnects go at once)
    const lastShown = viewRef.current === 'arena' && revealRef.current?.match_over;
    const wait = lastShown ? Math.min((info?.rules.result_seconds ?? 3) * 1000, 3000) : 0;
    setTimeout(() => leaveTo(P.duelResult(e.match_id), state), wait);
  });

  useDuelEvent<StickerEvent>(DUEL_S2C.sticker, (e) => {
    if (!ours(e)) return;
    const key = ++bubbleKey.current;
    setBubbles((b) => [...b.filter((x) => x.from !== e.from), { key, sticker_id: e.sticker_id, from: e.from }]);
    setTimeout(() => setBubbles((b) => b.filter((x) => x.key !== key)), 2600);
  });

  useDuelEvent<OpponentPresenceEvent>(DUEL_S2C.opponentLeft, (e) => {
    if (!ours(e)) return;
    setGrace(toLocal(e.grace_until, offRef.current) ?? -1);
  });
  useDuelEvent<OpponentPresenceEvent>(DUEL_S2C.opponentBack, (e) => {
    if (ours(e)) setGrace(null);
  });

  // ── stickers ──────────────────────────────────────────────────────────────────────────
  const cooldown = info?.rules.sticker_cooldown_ms ?? 1500;
  const sendSticker = async (id: number) => {
    if (Date.now() < stickerUntil) return;
    setStickerUntil(Date.now() + cooldown);
    setTimeout(() => setStickerUntil(0), cooldown);
    await emit(DUEL_C2S.sticker, { sticker_id: id });
  };

  // ── leaving = forfeit ───────────────────────────────────────────────────────────────────
  const live = view !== 'loading';
  const blocker = useBlocker(({ currentLocation, nextLocation }) => live && !allowLeave.current && !endedRef.current && currentLocation.pathname !== nextLocation.pathname);
  const leaveOpen = askLeave || blocker.state === 'blocked';
  const confirmLeave = async () => {
    const fromBlocker = blocker.state === 'blocked';
    setAskLeave(false);
    const r = await emit(DUEL_C2S.leave, {});
    if (fromBlocker) {
      allowLeave.current = true;
      blocker.proceed?.();
    } else if (!r.ok) failed(r.error, r.match_id);
    // otherwise match:end (lose, forfeit) arrives and shows DuelLose
  };
  const stay = () => {
    setAskLeave(false);
    if (blocker.state === 'blocked') blocker.reset?.();
  };

  // ── drawing ───────────────────────────────────────────────────────────────────────────
  const rules = info?.rules;
  const isBot = info?.mode === 'bot';
  const oppName = opponentName(info?.opponent, t);
  const myNick = me.data?.nickname ?? '';
  const opp = { init: shortName(oppName), score: score.opponent, name: oppName };
  const mine = { init: shortName(myNick), score: score.you, name: myNick || t('duelhistory_you') };
  const scoreAria = t('duel_live_score_aria', { me: score.you, opp: score.opponent, name: oppName });
  const suddenRound = (no: number) => turns.filter((x) => x.sudden_death && x.no <= no).length + (turns.some((x) => x.no === no) ? 0 : 1);
  const turnLabel = (no: number, sd: boolean) => (sd ? t('duel_live_turn_sudden', { n: suddenRound(no) }) : t('duel_live_turn_n', { n: no, total: rules?.turns ?? 5 }));

  // the turn + a visible way out (owner, 2026-12-08: "practice with Pruk" had no button to leave)
  const centerFor = (label: string) => (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, margin: '-4px 0' }}>
      <span style={{ ...goldPill, borderRadius: 999, padding: '0 12px', fontFamily: FONT, fontWeight: 900, fontSize: 15, lineHeight: 1.6, color: forest, whiteSpace: 'nowrap' }}>{label}</span>
      <button
        type="button"
        onClick={() => setAskLeave(true)}
        aria-label={isBot ? t('duel_live_leave_bot_yes') : t('duel_live_leave')}
        style={{ minHeight: 48, minWidth: 48, padding: '0 14px', borderRadius: 999, background: cream, color: forest, border: `3px solid ${buttonGreen}`, boxSizing: 'border-box', fontFamily: FONT, fontWeight: 900, fontSize: 15, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
        {t('duel_live_exit')}
      </button>
    </div>
  );

  const header = (label: string) => <ScoreHeader opp={opp} mine={mine} scoreAria={scoreAria} center={centerFor(label)} />;

  let body: ReactNode = null;
  if (view === 'loading' || !rules) {
    body = (
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 18, color: cream }} role="status">
        {problem === 'offline' ? t('duel_live_offline') : t('duel_live_loading')}
      </div>
    );
  } else if (view === 'pick') {
    const no = turn && turn.no > turns.length ? turn.no : turns.length + 1;
    const sd = turn && turn.no > turns.length ? turn.sudden : !!sudden;
    body = (
      <PickView
        header={header(turnLabel(no, sd))}
        turn={turn && turn.no > turns.length ? turn : null}
        hand={hand}
        rules={rules}
        sel={sel}
        onSelect={setSel}
        queued={queued}
        onPlay={play}
        now={now}
        stickerCooling={now < stickerUntil}
        onSticker={sendSticker}
        suddenNext={!!sd}
      />
    );
  } else if (view === 'reveal' && locked) {
    body = <RevealView header={header(turnLabel(locked.no, locked.sudden))} revealAt={locked.revealAt} youRandom={locked.youRandom} now={now} />;
  } else if (view === 'arena' && reveal) {
    body = (
      <ArenaView
        header={header(turnLabel(reveal.no, reveal.sudden_death))}
        reveal={reveal}
        rules={rules}
        lang={lang}
        nextSlot={sel}
        onNext={setSel}
        queued={queued}
        onPlay={play}
        nextAt={toLocal(reveal.next_at, offRef.current)}
        now={now}
        stickerCooling={now < stickerUntil}
        onSticker={sendSticker}
      />
    );
  } else if (view === 'sudden') {
    body = (
      <SuddenView
        oppAvatar={opp}
        mine={mine}
        scoreAria={scoreAria}
        center={centerFor(sudden && sudden.round > 1 ? t('duel_live_turn_sudden', { n: sudden.round }) : t('duel_live_turns_done', { n: rules.turns }))}
        score={score}
        hand={hand}
        onPick={() => setView('pick')}
      />
    );
  }

  const graceLeft = grace != null && grace > 0 ? Math.max(0, Math.ceil((grace - now) / 1000)) : null;
  const stickerLabel = (id: number) => t(`duelarena_st${id}`);

  return (
    <div lang={LANG_TAG[lang]} style={{ position: 'relative' }}>
      {body}
      {live && (
        <DemoSlot
          page="duel"
          float
          api={{
            matchId: param ?? idRef.current,
            leave: () => {
              allowLeave.current = true;
            },
          }}
        />
      )}

      {/* stickers from either side (DuelArena "sent" bubble) */}
      <div role="status" aria-live="polite" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', maxWidth: 480, margin: '0 auto' }}>
        {bubbles.map((b) => (
          <div
            key={b.key}
            style={{
              position: 'absolute',
              top: 100,
              ...(b.from === 'you' ? { right: 18, borderRadius: '18px 18px 4px 18px' } : { left: 18, borderRadius: '18px 18px 18px 4px' }),
              padding: '8px 14px',
              background: b.from === 'opponent' ? purple : cream,
              color: forest,
              border: `3px solid ${b.from === 'opponent' ? cream : gold}`,
              boxShadow: `0 3px 0 ${goldDeep}`,
              fontFamily: FONT,
              fontWeight: 900,
              fontSize: 19,
              boxSizing: 'border-box',
              animation: 'pop .35s cubic-bezier(.3,1.6,.5,1) both',
              zIndex: 8,
            }}
          >
            {b.from === 'opponent' ? t('duel_live_sticker_from', { name: oppName, sticker: stickerLabel(b.sticker_id) }) : stickerLabel(b.sticker_id)}
          </div>
        ))}
      </div>

      {(grace != null || conn === 'reconnecting' || (problem === 'offline' && view !== 'loading')) && (
        <div role="status" style={{ position: 'absolute', top: 100, left: '50%', transform: 'translateX(-50%)', width: 'calc(100% - 28px)', maxWidth: 452, boxSizing: 'border-box', zIndex: 9, padding: '10px 14px', borderRadius: 16, ...goldPill, color: forest, fontFamily: FONT, fontWeight: 800, fontSize: 16, textAlign: 'center' }}>
          {conn === 'reconnecting' || problem === 'offline'
            ? t('duel_live_reconnecting')
            : graceLeft != null
              ? t('duel_live_opp_left', { s: graceLeft })
              : t('duel_live_opp_left_wait')}
        </div>
      )}

      {leaveOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 20, background: forestA(0.78), display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, fontFamily: FONT }}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="duel-leave-q" style={{ width: '100%', maxWidth: 380, ...goldRim(28) }}>
            <div style={{ borderRadius: 24, background: cream, color: forest, padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <p id="duel-leave-q" style={{ margin: 0, fontWeight: 900, fontSize: 20, lineHeight: 1.6, textAlign: 'center' }}>
                {t(isBot ? 'duel_live_leave_bot_q' : 'duel_live_leave_q')}
              </p>
              <button type="button" autoFocus onClick={stay} onFocus={focusRingOnCream} onBlur={clearFocusRing} style={{ ...primaryButton, fontFamily: FONT, fontSize: 20, cursor: 'pointer' }}>
                {t('duel_live_stay')}
              </button>
              <button type="button" onClick={confirmLeave} onFocus={focusRingOnCream} onBlur={clearFocusRing} style={{ ...dangerButton, fontFamily: FONT, fontSize: 18, cursor: 'pointer' }}>
                {t(isBot ? 'duel_live_leave_bot_yes' : 'duel_live_leave_yes')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

