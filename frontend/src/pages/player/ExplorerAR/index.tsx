// ExplorerAR (/explore/:spotId) · design/screens/ExplorerAR.dc.html (docs/02 row 71, 03 §1). Runs the explorer
// mini game (games/explorer_lens) for one spot: GET /explore/spots (the spot), GET /me/run/current (the run's mode),
// difficulty params = settings.difficulty.explorer_lens[mode] sent with each spot (GET /explore/spots); the shared
// defaults only when an older server leaves them out. Pause / walking pause (GamePauseWalk) like GamePlay; the result goes to
// POST /explore/:spotId/plays with the device position (or the offline queue) and is shown here (ExploreResult).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { DEFAULT_SETTINGS } from '@bcq/shared';
import type { ExplorePlayResponse, ExploreSpot, Lang, Mode, PlantContent, RawResult } from '@bcq/shared';
import { isApiError, useFixtures } from '@/api/client';
import { useCurrentRun } from '@/api/onboarding';
import { usePublicSettings } from '@/api/settings';
import { NO_POSITION, currentPosition, submitExplorePlay, useExploreSpots, type DevicePosition } from '@/api/explore';
import { newClientId, removeQueued } from '@/offline/queue';
import { useQueuedPlay } from '@/offline/useQueuedPlay';
import { R } from '@/app/paths';
import { FIXTURE_MODE, VISUAL_MODE } from '@/app/env';
import { PageFallback } from '@/app/PageFallback';
import { LANG_TAG, LANGS, fmtNum } from '@/i18n';
import { GameHost } from '@/games/GameHost';
import { useWalking } from '@/games/_shared/walkDetector';
import { DESIGN_SAMPLE_POSITION } from '../MapScreen/mapGeo';
import { ExploreProblem, ExploreResultView, ExploreShell, titleStyle } from './ExploreResult';
import { DemoSlot } from '@/demo';

const GAME = 'explorer_lens' as const;
const ff = "Prompt, 'Noto Sans SC', sans-serif";

type Problem = { kind: 'too_far'; distance: number | null; allowed: number | null } | { kind: 'gps' } | { kind: 'not_found' } | { kind: 'replay' };

/** error code → page (same as GamePlay for run / session errors) */
const LEAVE_ROUTE: Record<string, string> = { RUN_EXPIRED: R.ErrRunExpired, NO_RUN: R.ErrRunExpired, NO_SESSION: R.Login };

export default function ExplorerAR() {
  const { spotId } = useParams();
  const id = Number(spotId);
  if (!Number.isInteger(id) || id < 1) return <Navigate to={R.ErrNotFound} replace />;
  return <SpotPage key={id} id={id} />;
}

function SpotPage({ id }: { id: number }) {
  const spots = useExploreSpots();
  const current = useCurrentRun();
  if (spots.error) {
    const to = isApiError(spots.error) ? LEAVE_ROUTE[spots.error.code] : undefined;
    if (to) return <Navigate to={to} replace />;
    return <ProblemView p={{ kind: 'not_found' }} />;
  }
  if (!spots.data || current.isPending) return <PageFallback />;
  const run = current.data?.run ?? null;
  if (!run || run.status === 'expired' || run.status === 'refunded') return <Navigate to={R.ErrRunExpired} replace />;
  const spot = spots.data.find((s) => s.id === id);
  if (!spot) return <ProblemView p={{ kind: 'not_found' }} />;
  if (spot.plays_left <= 0) return <ProblemView p={{ kind: 'replay' }} />;
  return <Play spot={spot} mode={run.mode} />;
}

function ProblemView({ p, onRetry }: { p: Problem; onRetry?: () => void }) {
  const { t } = useTranslation();
  const settings = usePublicSettings();
  switch (p.kind) {
    case 'too_far':
      return (
        <ExploreProblem
          title={t('explore_too_far_title')}
          body={p.distance != null && p.allowed != null ? t('explore_too_far_body', { m: fmtNum(Math.round(p.distance)), allowed: fmtNum(Math.round(p.allowed)) }) : t('explore_too_far_body_plain')}
          onRetry={onRetry}
        />
      );
    case 'gps':
      return <ExploreProblem title={t('explore_gps_title')} body={t('explore_gps_body')} onRetry={onRetry} />;
    case 'replay':
      return <ExploreProblem title={t('explore_replay_title')} body={t('explore_replay_body', { n: settings.data?.replays_per_day ?? DEFAULT_SETTINGS.replays_per_day })} />;
    default:
      return <ExploreProblem title={t('explore_not_found_title')} body={t('explore_not_found_body')} />;
  }
}

/** spot → the plant content the game gets through props */
function plantOf(spot: ExploreSpot, lang: Lang): PlantContent {
  return { plantId: spot.plant.id, name: spot.name[lang] ?? spot.name.th ?? '', scientific: spot.plant.scientific, element: null, art: spot.plant.art, facts: [] };
}

function Play({ spot, mode }: { spot: ExploreSpot; mode: Mode }) {
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const fixture = useFixtures();
  const lang: Lang = (LANGS as string[]).includes(i18n.language) ? (i18n.language as Lang) : 'th';
  const preset = VISUAL_MODE && FIXTURE_MODE ? ('design' as const) : undefined;
  const params = spot.params && Object.keys(spot.params).length ? spot.params : (DEFAULT_SETTINGS.difficulty[GAME]?.[mode] ?? {});
  const plant = useMemo(() => plantOf(spot, lang), [spot, lang]);
  const [runKey, setRunKey] = useState(0);
  const [phase, setPhase] = useState<'play' | 'sending' | 'failed'>('play');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [result, setResult] = useState<ExplorePlayResponse | null>(null);
  const [queuedId, setQueuedId] = useState<string | null>(null);
  // one attempt = one client_play_id and one start time ("restart" keeps both, like GamePlay)
  const attempt = useRef({ clientPlayId: newClientId(), startedAt: null as string | null, startedMs: 0 });
  const lastRaw = useRef<RawResult | null>(null);
  // the position when the game starts (asked once, in parallel with the game)
  const startPos = useRef<Promise<DevicePosition> | null>(null);
  const locate = (): Promise<DevicePosition> => (fixture ? Promise.resolve({ ...DESIGN_SAMPLE_POSITION }) : currentPosition());
  if (!startPos.current && !preset) startPos.current = locate();
  const walking = useWalking(phase === 'play' && !problem && !result && !queuedId && !preset);

  async function send(raw: RawResult, fresh = false) {
    lastRaw.current = raw;
    setProblem(null);
    setPhase('sending');
    const a = attempt.current;
    let pos = fresh ? NO_POSITION : await (startPos.current ?? Promise.resolve(NO_POSITION));
    if (pos.lat == null) pos = await locate();
    try {
      const out = await submitExplorePlay(spot.id, {
        game_type: GAME,
        raw,
        duration_ms: Math.max(0, Math.round(Number.isFinite(raw.durationMs) ? raw.durationMs : Date.now() - a.startedMs)),
        events_digest: raw.events ?? null,
        client_started_at: a.startedAt ?? new Date().toISOString(),
        client_play_id: a.clientPlayId,
        lat: pos.lat,
        lng: pos.lng,
        accuracy: pos.accuracy,
      });
      if (out.kind === 'sent') {
        setResult(out.result);
        void qc.invalidateQueries({ queryKey: ['explore'] });
        void qc.invalidateQueries({ queryKey: ['run'] });
        void qc.invalidateQueries({ queryKey: ['cards'] });
      } else setQueuedId(out.clientPlayId);
    } catch (e) {
      if (!isApiError(e)) return setPhase('failed');
      const to = LEAVE_ROUTE[e.code];
      if (to) return nav(to, { replace: true });
      const d = (e.details ?? {}) as { distance_m?: unknown; allowed_m?: unknown };
      const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
      if (e.code === 'TOO_FAR') setProblem({ kind: 'too_far', distance: n(d.distance_m), allowed: n(d.allowed_m) });
      else if (e.code === 'GPS_REQUIRED') setProblem({ kind: 'gps' });
      else if (e.code === 'SPOT_NOT_FOUND') setProblem({ kind: 'not_found' });
      else if (e.code === 'REPLAY_LIMIT') {
        void qc.invalidateQueries({ queryKey: ['explore'] });
        setProblem({ kind: 'replay' });
      } else setPhase('failed');
    }
  }

  const resend = () => lastRaw.current && void send(lastRaw.current, true);

  if (result) return <ExploreResultView r={result} />;
  if (queuedId) return <Queued id={queuedId} onRetry={resend} />;
  if (problem) return <ProblemView p={problem} onRetry={problem.kind === 'too_far' || problem.kind === 'gps' ? resend : undefined} />;

  return (
    <div lang={LANG_TAG[lang]} style={{ position: 'relative' }}>
      <GameHost
        gameId={GAME}
        mode={mode}
        params={params}
        plant={plant}
        lang={lang}
        preset={preset}
        runKey={runKey}
        walking={walking}
        onStarted={() => {
          if (!attempt.current.startedAt) {
            attempt.current.startedAt = new Date().toISOString();
            attempt.current.startedMs = Date.now();
          }
        }}
        onRestart={() => setRunKey((k) => k + 1)}
        // exit from the pause menu: this play does not count (nothing is sent)
        onQuit={() => nav(R.MapScreen, { replace: true })}
        // the explorer has no fallback game (the game itself plays without camera / gyro)
        onFallback={() => nav(R.MapScreen, { replace: true })}
        onEnd={(raw) => {
          if (phase === 'play') void send(raw);
        }}
      />
      {phase === 'play' ? <DemoSlot page="explore" float api={{ send: (raw: RawResult) => send(raw) }} /> : null}
      {phase !== 'play' ? (
        <div role={phase === 'failed' ? 'alertdialog' : 'status'} aria-live="polite" style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', justifyContent: 'center' }}>
          <div style={{ width: '100%', maxWidth: 480, minHeight: '100dvh', background: 'rgba(14, 36, 25, 0.82)', fontFamily: ff, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, boxSizing: 'border-box' }}>
            {phase === 'sending' ? (
              <>
                <span aria-hidden="true" style={{ width: 56, height: 56, borderRadius: '50%', border: '6px solid #FFFDF8', borderTopColor: '#E8C95A', animation: 'spin 1s linear infinite' }} />
                <p style={{ margin: 0, color: '#FFFDF8', fontWeight: 900, fontSize: 22 }}>{t('play_sending')}</p>
              </>
            ) : (
              <>
                <p style={{ margin: 0, color: '#FFFDF8', fontWeight: 900, fontSize: 24, textAlign: 'center' }}>{t('play_send_failed')}</p>
                <button
                  type="button"
                  onClick={() => lastRaw.current && void send(lastRaw.current)}
                  style={{ boxSizing: 'content-box', padding: '0 28px', height: 60, borderRadius: 20, background: '#2F7D4A', border: '3px solid #0E2419', boxShadow: '0 6px 0 #0E2419', color: '#FFFFFF', fontFamily: ff, fontWeight: 900, fontSize: 22 }}
                >
                  {t('common_try_again')}
                </button>
                <button
                  type="button"
                  onClick={() => nav(R.MapScreen, { replace: true })}
                  style={{ boxSizing: 'content-box', padding: '0 20px', height: 48, background: 'none', border: 'none', color: '#F7F2E6', fontFamily: ff, fontWeight: 800, fontSize: 18 }}
                >
                  {t('explore_back_to_map')}
                </button>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Saved offline: wait for OfflineSync, then show the result (or the reason it was refused). */
function Queued({ id, onRetry }: { id: string; onRetry(): void }) {
  const { t } = useTranslation();
  const q = useQueuedPlay(id);
  // keep the outcome once known, then drop the entry from the queue (shown once, like Result)
  const [out, setOut] = useState<{ result?: ExplorePlayResponse; refused?: string } | null>(null);
  useEffect(() => {
    if (out) return;
    if (q.status === 'sent') setOut({ result: q.result as unknown as ExplorePlayResponse });
    else if (q.status === 'refused') setOut({ refused: q.error.code });
    else return;
    void removeQueued(id);
  }, [q, out, id]);
  if (out?.result) return <ExploreResultView r={out.result} />;
  if (out?.refused) {
    const c = out.refused;
    const p: Problem = c === 'TOO_FAR' ? { kind: 'too_far', distance: null, allowed: null } : c === 'GPS_REQUIRED' ? { kind: 'gps' } : c === 'REPLAY_LIMIT' ? { kind: 'replay' } : { kind: 'not_found' };
    return <ProblemView p={p} onRetry={p.kind === 'too_far' || p.kind === 'gps' ? onRetry : undefined} />;
  }
  return (
    <ExploreShell>
      <div role="status" style={{ position: 'relative', marginTop: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, textAlign: 'center' }}>
        <h1 style={{ margin: 0, ...titleStyle, fontSize: 34 }}>{t('result_waiting_title')}</h1>
        <p style={{ margin: 0, maxWidth: 340, fontWeight: 800, fontSize: 18, lineHeight: 1.4 }}>{t('result_waiting_body')}</p>
      </div>
      <div style={{ marginTop: 'auto' }} />
    </ExploreShell>
  );
}
