// DuelMatching (/duel/match) — design/screens/DuelMatching.dc.html. Random queue (deck ATK within ±band %, the
// server's in-memory queue): radar, time waited, cancel. match:start → /duel/play/:id. After queue_wait_seconds
// the server gives up (match:queue_timeout) and the page offers the suggested bot (no GP) or another search.
// ?bot=easy|medium|hard (DuelLobby's mascot cards) starts a bot match at once.
// The design's "จำลอง: เจอคู่แล้ว ▶" link is a prototype shortcut (docs/11 A); its slot holds the status line.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BOT_LEVELS, DUEL_BOTS, DUEL_C2S, DUEL_S2C, type BotLevel, type DuelStatusAck, type DuelStatusEvent, type MatchJoinAck, type MatchStartEvent, type QueueAck, type QueueTimeoutEvent } from '@bcq/shared';
import { P, R } from '@/app/paths';
import { LANG_TAG, currentLang } from '@/i18n';
import { DUEL_CONNECTED, clockOffset, toLocal, useDuelEvent, useDuelSocket, type DuelClientError } from '@/api/duelSocket';
import { useDeck } from '@/api/duel';
import { CardBack, BackTile, FONT, INK, clock, fmt, pageStyle, useNow } from '../DuelMatch/ui';
import { PAGE_TITLE } from '@/components/PageHeader';

type Phase = 'starting' | 'searching' | 'timeout' | 'bot' | 'error';

export default function DuelMatching() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const lang = currentLang();
  const { conn, emit } = useDuelSocket();
  const now = useNow(500);
  const botParam = params.get('bot');
  const botLevel = BOT_LEVELS.includes(botParam as BotLevel) ? (botParam as BotLevel) : null;

  const [phase, setPhase] = useState<Phase>(botLevel ? 'bot' : 'starting');
  const phaseRef = useRef<Phase>(phase);
  phaseRef.current = phase;
  const [queue, setQueue] = useState<{ startLocal: number; totalMs: number; deckAtk: number } | null>(null);
  const [suggest, setSuggest] = useState<{ level: BotLevel; waited: number } | null>(null);
  const [error, setError] = useState<DuelClientError | null>(null);
  const started = useRef(false);
  const gone = useRef(false);
  // the ±band of the random queue (settings duel.match_atk_band_pct); 100 or more pairs any decks: no band shown
  const bandPct = useDeck().data?.rules.match_atk_band_pct ?? null;
  const band = bandPct != null && bandPct < 100 ? bandPct : null;

  const goMatch = useCallback(
    (id: number) => {
      if (gone.current) return;
      gone.current = true;
      nav(P.duel(id), { replace: true });
    },
    [nav],
  );

  const fail = useCallback(
    (e: DuelClientError, matchId?: number) => {
      if (e === 'ALREADY_IN_MATCH' && matchId) return goMatch(matchId);
      if (e === 'NO_SESSION') return nav(R.Login, { replace: true });
      setError(e);
      setPhase('error');
    },
    [goMatch, nav],
  );

  const startQueue = useCallback(async () => {
    setPhase('starting');
    setError(null);
    setSuggest(null);
    const r = await emit<QueueAck>(DUEL_C2S.queue, {});
    if (!r.ok) return fail(r.error, r.match_id);
    // "waited" runs on the server clock: queued_at moved onto this phone's clock by the server_now offset
    const queuedAt = Date.parse(r.queued_at);
    const startLocal = toLocal(r.queued_at, clockOffset(r.server_now)) ?? Date.now();
    setQueue({ startLocal: Math.min(Date.now(), startLocal), totalMs: Math.max(0, Date.parse(r.until) - queuedAt), deckAtk: r.deck_atk });
    if (!gone.current) setPhase('searching');
  }, [emit, fail]);

  const startBot = useCallback(
    async (level: BotLevel) => {
      setPhase('bot');
      setError(null);
      const r = await emit<MatchJoinAck>(DUEL_C2S.bot, { level });
      if (r.ok) goMatch(r.match_id);
      else fail(r.error, r.match_id);
    },
    [emit, fail, goMatch],
  );

  // start once the socket is up
  useEffect(() => {
    if (conn === 'no_session') nav(R.Login, { replace: true });
    if (conn !== 'connected' || started.current) return;
    started.current = true;
    if (botLevel) void startBot(botLevel);
    else void startQueue();
  }, [conn, nav, botLevel, startBot, startQueue]);

  // leaving the page (back, cancel) drops the queue; harmless once a match started. Deferred so React's
  // dev-mode remount (StrictMode) does not cancel the queue it just joined.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      setTimeout(() => {
        if (!mounted.current && !gone.current) void emit(DUEL_C2S.cancel, {});
      }, 0);
    };
  }, [emit]);

  useDuelEvent<MatchStartEvent>(DUEL_S2C.start, (e) => goMatch(e.match_id));
  useDuelEvent<QueueTimeoutEvent>(DUEL_S2C.queueTimeout, (e) => {
    phaseRef.current = 'timeout';
    setSuggest({ level: e.suggest_bot, waited: e.waited_seconds });
    setPhase('timeout');
  });
  useDuelEvent<DuelStatusEvent>(DUEL_S2C.status, (e) => {
    if (e.active?.kind === 'match') goMatch(e.active.match_id);
  });
  useDuelEvent<{ code: DuelClientError; match_id?: number }>(DUEL_S2C.error, (e) => {
    if (phaseRef.current !== 'timeout') fail(e.code, e.match_id);
  });
  useDuelEvent(DUEL_CONNECTED, async () => {
    if (!started.current || gone.current || phaseRef.current !== 'searching') return;
    const st = await emit<DuelStatusAck>(DUEL_C2S.status, {});
    if (!st.ok || gone.current || phaseRef.current !== 'searching') return;
    if (st.active?.kind === 'match') return goMatch(st.active.match_id);
    if (st.active?.kind !== 'queue') void startQueue();
  });

  const cancel = () => {
    gone.current = true;
    void emit(DUEL_C2S.cancel, {});
    nav(R.DuelLobby, { replace: true });
  };

  const waitedMs = queue ? Math.min(queue.totalMs || Infinity, now - queue.startLocal) : 0;
  const botName = (l: BotLevel) => t(DUEL_BOTS[l].name_key);
  const title =
    phase === 'timeout' ? t('duel_live_no_match') : phase === 'bot' && botLevel ? t('duel_live_bot_starting', { name: botName(botLevel) }) : phase === 'error' ? t('duel_live_offline') : t('duelmatching_finding_a_match');
  const searching = phase === 'searching' || phase === 'starting' || phase === 'bot';

  const status =
    phase === 'timeout' && suggest
      ? t('duel_live_no_match_hint', { s: suggest.waited })
      : phase === 'error' && error === 'ALREADY_IN_MATCH'
        ? t('duel_live_err_in_match')
        : conn === 'reconnecting'
          ? t('duel_live_reconnecting')
          : '';

  return (
    <div lang={LANG_TAG[lang]} style={pageStyle('16px 16px 26px', 14)}>
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '50%',
          top: 360,
          width: 760,
          height: 760,
          margin: '-380px 0 0 -380px',
          borderRadius: '50%',
          background: 'repeating-conic-gradient(rgba(232, 201, 90, 0.25) 0 8deg, rgba(232, 201, 90, 0) 8deg 20deg)',
          WebkitMaskImage: 'radial-gradient(circle, #000 10%, transparent 58%)',
          maskImage: 'radial-gradient(circle, #000 10%, transparent 58%)',
          animation: 'spin 22s linear infinite',
        }}
      />
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 12, minHeight: 48 }}>
        <BackTile label={t('common_cancel')} onClick={cancel} />
        <h1 style={PAGE_TITLE}>{t('common_random_match')}</h1>
      </div>
      <div style={{ position: 'relative', flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 22 }}>
        <div style={{ position: 'relative', width: 250, height: 250, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {searching && (
            <>
              <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '4px solid #5FA8D3', animation: 'ping 2s ease-out infinite' }} />
              <span aria-hidden="true" style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '4px solid #5FA8D3', animation: 'ping 2s ease-out 1s infinite' }} />
              <span aria-hidden="true" style={{ position: 'absolute', inset: 20, borderRadius: '50%', background: 'conic-gradient(rgba(95, 168, 211, 0.6) 0deg, transparent 80deg)', animation: 'spin 1.6s linear infinite' }} />
            </>
          )}
          <div style={{ position: 'relative', display: 'flex', gap: 8 }}>
            <CardBack w={84} h={118} inner={{ transform: 'rotate(-10deg)', animation: searching ? 'flip__DuelMatching 1.6s ease-in-out infinite' : 'none' }} />
            <CardBack w={84} h={118} inner={{ transform: 'rotate(10deg)', animation: searching ? 'flip__DuelMatching 1.6s ease-in-out .4s infinite' : 'none' }} />
          </div>
        </div>
        <h1 role="status" style={{ margin: 0, fontWeight: 900, fontSize: 36, lineHeight: 1.1, textAlign: 'center', color: '#FFFDF8', textShadow: '0 3px 0 #0E2419, 3px 0 0 #0E2419, -3px 0 0 #0E2419, 0 -3px 0 #0E2419, 0 6px 0 #000', animation: 'pop .6s cubic-bezier(.3,1.6,.5,1) both' }}>
          {title}
        </h1>
        {queue && phase === 'searching' && (
          <div style={{ display: 'flex', gap: 8 }}>
            <span style={{ height: 44, padding: '0 16px', borderRadius: 999, background: '#FFFDF8', color: '#1B3B2B', border: `3px solid ${INK}`, display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 18 }}>
              {band != null ? t('duel_live_atk_band', { atk: fmt(queue.deckAtk), pct: band }) : `ATK ${fmt(queue.deckAtk)}`}
            </span>
            <span role="timer" aria-label={t('duel_live_waited', { time: clock(waitedMs) })} style={{ height: 44, padding: '0 16px', borderRadius: 999, background: '#E8C95A', color: '#1B3B2B', border: `3px solid ${INK}`, display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 18 }}>
              {clock(waitedMs)}
            </span>
          </div>
        )}
        {phase === 'timeout' && suggest && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: 10, width: '100%', maxWidth: 320 }}>
            <button type="button" onClick={() => void startBot(suggest.level)} style={{ height: 56, borderRadius: 18, border: `3px solid ${INK}`, background: '#E8C95A', color: '#1B3B2B', boxShadow: `0 5px 0 ${INK}`, fontFamily: FONT, fontWeight: 900, fontSize: 19, cursor: 'pointer' }}>
              {t('duel_live_play_bot', { name: botName(suggest.level) })} ({t('duellobby_no_gp')})
            </button>
            <button type="button" onClick={() => void startQueue()} style={{ height: 56, borderRadius: 18, border: `3px solid ${INK}`, background: '#2F7D4A', color: '#FFFFFF', boxShadow: `0 5px 0 ${INK}`, fontFamily: FONT, fontWeight: 900, fontSize: 19, cursor: 'pointer' }}>
              {t('duel_live_search_again')}
            </button>
          </div>
        )}
        {phase === 'error' && (
          <button type="button" onClick={() => void (botLevel ? startBot(botLevel) : startQueue())} style={{ height: 56, padding: '0 22px', borderRadius: 18, border: `3px solid ${INK}`, background: '#2F7D4A', color: '#FFFFFF', boxShadow: `0 5px 0 ${INK}`, fontFamily: FONT, fontWeight: 900, fontSize: 19, cursor: 'pointer' }}>
            {t('common_try_again')}
          </button>
        )}
      </div>
      <p data-matching-status="" aria-live="polite" style={{ position: 'relative', margin: 0, minHeight: 24, textAlign: 'center', fontWeight: 900, fontSize: 16, color: '#CFE0D2' }}>
        {status}
      </p>
      <button
        type="button"
        onClick={cancel}
        style={{ marginTop: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', height: 60, borderRadius: 20, background: '#FFFDF8', border: `3px solid ${INK}`, boxShadow: `0 6px 0 ${INK}`, color: '#1B3B2B', fontFamily: FONT, fontWeight: 900, fontSize: 20, boxSizing: 'content-box', padding: 0, cursor: 'pointer' }}
      >
        {t('common_cancel')}
      </button>
    </div>
  );
}
