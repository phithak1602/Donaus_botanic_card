// GamePlay (/station/:id/play[?fallback=1]) — mounts the station's mini game (or its fallback game) with the run's
// mode, difficulty params and plant content from GET /stations/:id/brief, then sends the result (docs/03 §4):
// POST /plays online, or the IndexedDB queue offline (submitPlay) → /station/:id/result with PlayResultState.
// Pause → "exit" = this play does not count (back to the station) · "restart" = the same attempt (same token).
// The game never talks to the API: it only reports through onEnd (CLAUDE.md).
import { useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import type { GameId, Lang, RawResult, StationBrief } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { useStationBrief } from '@/api/walk';
import { submitPlay } from '@/api/cards';
import { newClientId } from '@/offline/queue';
import { P, R } from '@/app/paths';
import { FIXTURE_MODE, VISUAL_MODE } from '@/app/env';
import { PageFallback, NotBuilt } from '@/app/PageFallback';
import { LANG_TAG, LANGS } from '@/i18n';
import { GameHost } from '@/games/GameHost';
import { DemoSlot } from '@/demo';
import { useDemoValue } from '@/demo/bridge';
import { hasGame } from '@/games/registry';
import { routeForError } from '../Station/errors';
import type { FallbackState, PlayResultState } from './state';
import { enterCheckin } from './checkinEntry';

const DARK = '#0E2419';
const ff = "Prompt, 'Noto Sans SC', sans-serif";

/** POST /plays error → page (03 §4, 07). CHECKIN_INVALID = the token is not for this station/run: scan again. */
const PLAY_ERROR_ROUTE: Record<string, string> = {
  CHECKIN_EXPIRED: R.ErrCheckinExpired,
  CHECKIN_INVALID: R.Scanner,
  REPLAY_LIMIT: R.ErrReplay,
  RUN_EXPIRED: R.ErrRunExpired,
  NO_RUN: R.ErrRunExpired,
  STATION_CLOSED: R.ErrStationClosed,
  NO_SESSION: R.Login,
};

/** Router state that may carry a fresh check-in (Scanner → Station → …). */
interface IncomingState {
  checkin?: { token?: string; expires_at?: string } | null;
  checkin_token?: string;
}

export default function GamePlay() {
  const { id } = useParams();
  const sid = Number(id);
  if (!Number.isInteger(sid) || sid < 1) return <Navigate to={R.ErrNotFound} replace />;
  return <PlayPage id={sid} />;
}

function PlayPage({ id }: { id: number }) {
  const brief = useStationBrief(id);
  const held = useRef<string | null>(null);
  const loc = useLocation();
  const [qs] = useSearchParams();
  const fallback = qs.get('fallback') === '1';

  if (brief.error) {
    const to = routeForError(brief.error);
    return <Navigate to={to ?? P.station(id)} replace />;
  }
  if (!brief.data) return <PageFallback />;
  const b = brief.data;
  const s = b.station;

  if (!s.active) return <Navigate to={R.ErrStationClosed} replace />;
  const st = (loc.state ?? null) as IncomingState | null;
  const fresh = st?.checkin?.token ?? st?.checkin_token ?? b.progress.checkin?.token ?? null;
  const expires = st?.checkin?.token ? st.checkin.expires_at : b.progress.checkin?.expires_at;
  const entry = enterCheckin(held.current, fresh, expires, Date.now());
  if (entry.kind === 'scan') return <Navigate to={R.Scanner} replace />;
  if (entry.kind === 'expired') return <Navigate to={R.ErrCheckinExpired} replace />;
  held.current = entry.token;
  const token = entry.token;
  if (b.progress.plays_left <= 0) return <Navigate to={R.ErrReplay} replace />;
  // staff set "use the fallback game" (AdminStations): explain first (FallbackNotice → ?fallback=1)
  if (s.force_fallback && !fallback) return <Navigate to={P.fallback(id)} replace state={{ forced: true, reason: 'staff' } satisfies FallbackState} />;

  const game: GameId = fallback ? s.fallback_game : s.game;
  if (!hasGame(game)) {
    // a game module not built yet (development): use the fallback game if that one exists
    if (!fallback && hasGame(s.fallback_game)) return <Navigate to={P.fallback(id)} replace state={{ reason: 'unavailable' } satisfies FallbackState} />;
    return <NotBuilt name={`games/${game}`} />;
  }
  return <Play key={`${game}-${fallback ? 1 : 0}`} brief={b} game={game} fallback={fallback} token={token} />;
}

function Play({ brief, game, fallback, token }: { brief: StationBrief; game: GameId; fallback: boolean; token: string }) {
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const id = brief.station.id;
  const lang: Lang = (LANGS as string[]).includes(i18n.language) ? (i18n.language as Lang) : 'th';
  const [runKey, setRunKey] = useState(0);
  const [phase, setPhase] = useState<'play' | 'sending' | 'failed'>('play');
  // one attempt = one client_play_id and one start time; "restart" keeps both (03 §4: counted as the same play)
  const attempt = useRef({ clientPlayId: newClientId(), startedAt: null as string | null, startedMs: 0 });
  const lastRaw = useRef<RawResult | null>(null);

  const leave = (to: string, state?: unknown) => nav(to, { replace: true, state });
  // demo mode only (simulated walking, see demo/actions.ts); always undefined otherwise
  const demoWalking = useDemoValue('play.walking');
  const toFallback = (reason: string) => leave(P.fallback(id), { reason, checkin: { token } } satisfies FallbackState & IncomingState);

  async function send(raw: RawResult) {
    lastRaw.current = raw;
    setPhase('sending');
    const a = attempt.current;
    const startedAt = a.startedAt ?? new Date().toISOString();
    try {
      const out = await submitPlay({
        checkin_token: token,
        game_type: game,
        is_fallback: fallback,
        raw,
        duration_ms: Math.max(0, Math.round(Number.isFinite(raw.durationMs) ? raw.durationMs : Date.now() - a.startedMs)),
        events_digest: raw.events ?? null,
        client_started_at: startedAt,
        client_play_id: a.clientPlayId,
      });
      const base = { station_id: id, game, is_fallback: fallback, raw, client_play_id: a.clientPlayId };
      const state: PlayResultState = out.kind === 'sent' ? { ...base, result: out.result } : { ...base, queued: true };
      leave(P.result(id), state);
      if (out.kind === 'sent') {
        // GP, station states, the card: refresh after leaving (OfflineSync does the same for queued plays)
        void qc.invalidateQueries({ queryKey: ['run'] });
        void qc.invalidateQueries({ queryKey: ['cards'] });
        // stale only: refetching now could redirect this page (plays_left) before the route changes
        void qc.invalidateQueries({ queryKey: ['brief', id], refetchType: 'none' });
      }
    } catch (e) {
      const to = isApiError(e) ? PLAY_ERROR_ROUTE[e.code] : undefined;
      if (to) {
        if (isApiError(e, 'REPLAY_LIMIT') || isApiError(e, 'CHECKIN_EXPIRED')) void qc.invalidateQueries({ queryKey: ['brief', id], refetchType: 'none' });
        leave(to);
      } else setPhase('failed');
    }
  }

  return (
    <div lang={LANG_TAG[lang]} style={{ position: 'relative' }}>
      <GameHost
        gameId={game}
        mode={brief.mode}
        params={fallback ? brief.fallback_params : brief.params}
        plant={brief.plant[lang] ?? brief.plant.th}
        lang={lang}
        preset={VISUAL_MODE && FIXTURE_MODE ? 'design' : undefined}
        runKey={runKey}
        autoWalkPause
        walking={demoWalking}
        onStarted={() => {
          if (!attempt.current.startedAt) {
            attempt.current.startedAt = new Date().toISOString();
            attempt.current.startedMs = Date.now();
          }
        }}
        onRestart={() => setRunKey((k) => k + 1)}
        // exit from the pause menu: this play does not count (nothing is sent)
        onQuit={() => leave(P.station(id))}
        onFallback={(reason) => {
          if (fallback) leave(P.station(id));
          else toFallback(reason);
        }}
        onEnd={(raw) => {
          if (phase === 'play') void send(raw);
        }}
      />
      {phase === 'play' ? (
        <DemoSlot
          page="play"
          float
          api={{ finish: (raw: RawResult) => void send(raw), toFallback: fallback ? undefined : () => toFallback('missing:camera') }}
        />
      ) : null}
      {phase !== 'play' ? (
        <div role={phase === 'failed' ? 'alertdialog' : 'status'} aria-live="polite" style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', justifyContent: 'center' }}>
          <div style={{ width: '100%', maxWidth: 480, minHeight: '100dvh', background: 'rgba(14, 36, 25, 0.82)', fontFamily: ff, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, boxSizing: 'border-box' }}>
            {phase === 'sending' ? (
              <>
                <span aria-hidden="true" style={{ width: 56, height: 56, borderRadius: '50%', border: `6px solid #FFFDF8`, borderTopColor: '#E8C95A', animation: 'spin 1s linear infinite' }} />
                <p style={{ margin: 0, color: '#FFFDF8', fontWeight: 900, fontSize: 22 }}>{t('play_sending')}</p>
              </>
            ) : (
              <>
                <p style={{ margin: 0, color: '#FFFDF8', fontWeight: 900, fontSize: 24, textAlign: 'center' }}>{t('play_send_failed')}</p>
                <button
                  type="button"
                  onClick={() => lastRaw.current && void send(lastRaw.current)}
                  style={{ boxSizing: 'content-box', padding: '0 28px', height: 60, borderRadius: 20, background: '#2F7D4A', border: `3px solid ${DARK}`, boxShadow: `0 6px 0 ${DARK}`, color: '#FFFFFF', fontFamily: ff, fontWeight: 900, fontSize: 22 }}
                >
                  {t('common_try_again')}
                </button>
                <button
                  type="button"
                  onClick={() => leave(P.station(id))}
                  style={{ boxSizing: 'content-box', padding: '0 20px', height: 48, background: 'none', border: 'none', color: '#F7F2E6', fontFamily: ff, fontWeight: 800, fontSize: 18 }}
                >
                  {t('common_back')}
                </button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
