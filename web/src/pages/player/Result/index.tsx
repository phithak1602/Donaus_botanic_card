// Result (/station/:id/result) — design/screens/Result.dc.html. The answer of POST /plays (router state from GamePlay,
// PlayResultState): the card reveal (face-down → shake → light by tier → flip → ATK counts up → tier stamp; PROMPTS
// คำสั่ง 4 item 4), step x/10, GP above the previous best only (04 §5), upgraded or kept, plays left, the flagged note
// (03 §4), the bonus quiz while open, play again (plays left + check-in still valid), map; the 10th station →
// RunComplete. A play saved offline shows "waiting to send" until OfflineSync sends it (useQueuedPlay).
import './result.css';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { DEFAULT_SETTINGS, tierForStep } from '@bcq/shared';
import type { PlayResponse, Tier } from '@bcq/shared';
import { api } from '@/api/client';
import { useStationBrief } from '@/api/walk';
import { usePublicSettings } from '@/api/settings';
import { FIXTURE_MODE, VISUAL_MODE } from '@/app/env';
import { P, R } from '@/app/paths';
import { reducedMotion, vibrate } from '@/app/prefs';
import { playSound } from '@/games/_shared/sound';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { PlantCard, SpinCard, TierSymbols } from '@/components/PlantCard';
import { TIER_LABEL_KEY } from '@/components/PlantCard/cardAssets';
import { removeQueued } from '@/offline/queue';
import { useQueuedPlay } from '@/offline/useQueuedPlay';
import type { PlayResultState } from '../GamePlay/state';
import { plantCardProps } from '../CardDetail/cardProps';
import { DemoSlot } from '@/demo';

const DARK = '#0E2419';
const INK = '#1B3B2B';
const CARD_W = 240;

/** "light by tier": rays, glow, filled step diamonds (rare = the design's blue) */
const LIGHT: Record<Tier, { rays: string; glow: string; step: string; stamp: string }> = {
  seedling: { rays: 'rgba(201, 169, 122, 0.55)', glow: 'rgba(232, 214, 180, 0.75)', step: '#C9A97A', stamp: '#E8D6B4' },
  common: { rays: 'rgba(127, 200, 169, 0.55)', glow: 'rgba(191, 227, 180, 0.75)', step: '#7FC8A9', stamp: '#BFE3B4' },
  rare: { rays: 'rgba(95, 168, 211, 0.55)', glow: 'rgba(185, 217, 234, 0.75)', step: '#5FA8D3', stamp: '#B9D9EA' },
  epic: { rays: 'rgba(232, 201, 90, 0.55)', glow: 'rgba(246, 237, 207, 0.8)', step: '#E8C95A', stamp: '#E8C95A' },
  legend: { rays: 'rgba(232, 180, 200, 0.55)', glow: 'rgba(255, 240, 200, 0.85)', step: '#E8B4C8', stamp: '#F6EDCF' },
  heritage: { rays: 'rgba(139, 95, 191, 0.55)', glow: 'rgba(232, 201, 90, 0.6)', step: '#B48CE0', stamp: '#E8C95A' },
};
const TITLE_KEY: Record<Tier, string> = {
  seedling: 'result_title_seedling',
  common: 'result_title_common',
  rare: 'result_excellent',
  epic: 'result_title_epic',
  legend: 'result_title_legend',
  heritage: 'result_excellent',
};

// the reveal, stage by stage (ms)
const STAGES = ['down', 'shake', 'light', 'flipout', 'flipin', 'count', 'stamp', 'done'] as const;
type Stage = (typeof STAGES)[number];
const DURATION: Record<Exclude<Stage, 'done'>, number> = {
  down: 550,
  shake: 750,
  light: 450,
  flipout: 230,
  flipin: 420,
  count: 900,
  stamp: 1100,
};
const at = (s: Stage, min: Stage) => STAGES.indexOf(s) >= STAGES.indexOf(min);

export default function Result() {
  const { id } = useParams();
  const sid = Number(id);
  if (!Number.isInteger(sid) || sid < 1) return <Navigate to={R.ErrNotFound} replace />;
  return <ResultPage stationId={sid} />;
}

function ResultPage({ stationId }: { stationId: number }) {
  const loc = useLocation();
  const st = (loc.state ?? null) as PlayResultState | null;
  // the design fixture without a play (direct visit, visual test): the POST /plays fixture's sample result
  const sample = useQuery({
    queryKey: ['result-sample', stationId],
    queryFn: () =>
      api.post<PlayResponse>('/plays', {
        checkin_token: `fixture-${stationId}`,
        game_type: 'pollinator',
        is_fallback: false,
        raw: { score: 0, durationMs: 60_000 },
        duration_ms: 60_000,
        events_digest: null,
        client_started_at: new Date().toISOString(),
        client_play_id: `design-sample-${stationId}`,
      }),
    enabled: FIXTURE_MODE && !st,
    staleTime: Infinity,
  });
  const queued = useQueuedPlay(st?.queued ? st.client_play_id : null);
  // a queued play that has been sent/refused: keep the outcome, then drop it from the queue (shown once)
  const [fromQueue, setFromQueue] = useState<{ result?: PlayResponse; refused?: string } | null>(null);
  useEffect(() => {
    if (fromQueue || !st?.queued) return;
    if (queued.status === 'sent') setFromQueue({ result: queued.result });
    else if (queued.status === 'refused') setFromQueue({ refused: queued.error.code });
    else return;
    void removeQueued(st.client_play_id);
  }, [queued, fromQueue, st]);

  if (!st && !FIXTURE_MODE) return <Navigate to={P.station(stationId)} replace />;
  const result = st?.result ?? fromQueue?.result ?? sample.data ?? null;
  if (result) return <Reveal key={result.play_id} r={result} stationId={stationId} />;
  if (fromQueue?.refused) return <Waiting refused />;
  if (st?.queued) {
    if (queued.status === 'missing') return <Navigate to={P.station(stationId)} replace />;
    if (queued.status === 'waiting') return <Waiting />;
  }
  return <Shell tier="rare" />;
}

/** page frame + background (rays, glow, twinkles) */
function Shell({ tier, children, sparks }: { tier: Tier; children?: ReactNode; sparks?: boolean }) {
  const lang = currentLang();
  const L = LIGHT[tier];
  return (
    <div
      lang={LANG_TAG[lang]}
      style={{
        width: '100%',
        maxWidth: 480,
        margin: '0 auto',
        minHeight: '100dvh',
        boxSizing: 'border-box',
        background: '#102A3A',
        fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
        color: '#F7F2E6',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '22px 20px 26px',
        gap: 12,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '50%',
          top: 330,
          width: 760,
          height: 760,
          margin: '-380px 0 0 -380px',
          borderRadius: '50%',
          background: `repeating-conic-gradient(${L.rays} 0 8deg, ${L.rays.replace(/[\d.]+\)$/, '0)')} 8deg 20deg)`,
          WebkitMaskImage: 'radial-gradient(circle, #000 10%, transparent 60%)',
          maskImage: 'radial-gradient(circle, #000 10%, transparent 60%)',
          animation: 'spin 18s linear infinite',
        }}
      />
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '50%',
          top: 330,
          width: 300,
          height: 300,
          margin: '-150px 0 0 -150px',
          borderRadius: '50%',
          background: `radial-gradient(circle, ${L.glow}, ${L.glow.replace(/[\d.]+\)$/, '0)')} 70%)`,
        }}
      />
      {sparks
        ? Array.from({ length: 12 }, (_, i) => (
            <span
              key={i}
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: '50%',
                top: 330,
                width: 0,
                height: 0,
                transform: `rotate(${i * 30}deg)`,
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  width: 6 + (i % 3) * 4,
                  height: 6 + (i % 3) * 4,
                  borderRadius: '50%',
                  background: ['#E8C95A', L.glow, '#FFFDF8', L.step][i % 4],
                  animation: `shoot ${(1.2 + (i % 3) * 0.3).toFixed(1)}s ease-out ${(0.3 + (i % 4) * 0.12).toFixed(2)}s infinite`,
                }}
              />
            </span>
          ))
        : null}
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 40,
          top: 170,
          fontSize: 26,
          lineHeight: 1.15,
          color: '#E8C95A',
          animation: 'twinkle 1.5s ease-in-out infinite',
        }}
      >
        ✦
      </span>
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          right: 44,
          top: 230,
          fontSize: 20,
          lineHeight: 1.15,
          color: '#FFFDF8',
          animation: 'twinkle 1.8s ease-in-out .5s infinite',
        }}
      >
        ✦
      </span>
      {children}
    </div>
  );
}

const titleStyle: CSSProperties = {
  fontWeight: 900,
  fontSize: 44,
  lineHeight: 1.05,
  color: '#E8C95A',
  textShadow: `0 3px 0 ${DARK}, 3px 0 0 ${DARK}, -3px 0 0 ${DARK}, 0 -3px 0 ${DARK}, 2px 2px 0 ${DARK}, -2px -2px 0 ${DARK}, 2px -2px 0 ${DARK}, -2px 2px 0 ${DARK}, 0 7px 0 #000`,
};
const pill = (bg: string): CSSProperties => ({
  height: 40,
  padding: '0 14px',
  borderRadius: 999,
  background: bg,
  color: INK,
  border: `3px solid ${DARK}`,
  boxSizing: 'border-box',
  display: 'inline-flex',
  alignItems: 'center',
  fontWeight: 900,
  fontSize: 18,
  whiteSpace: 'nowrap',
});
const bigBtn = (bg: string, color: string): CSSProperties => ({
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  gap: 6,
  height: 56,
  borderRadius: 18,
  background: bg,
  border: `3px solid ${DARK}`,
  boxShadow: `0 5px 0 ${DARK}`,
  color,
  fontWeight: 900,
  fontSize: 18,
  textDecoration: 'none',
});

function Reveal({ r, stationId }: { r: PlayResponse; stationId: number }) {
  const { t } = useTranslation();
  const brief = useStationBrief(stationId);
  const settings = usePublicSettings();
  const instant = VISUAL_MODE || reducedMotion();
  const [stage, setStage] = useState<Stage>(instant ? 'done' : 'down');
  const atk = r.atk ?? r.card.atk ?? null;
  const [shownAtk, setShownAtk] = useState<number | null>(instant ? atk : 0);

  // sounds of the reveal (owner, 2026-12-08): whoosh as the light comes, sparkle on the flip, the stamp, then GP
  useEffect(() => {
    if (stage === 'light') playSound('open');
    else if (stage === 'flipin') playSound('card');
    else if (stage === 'stamp') playSound(r.step >= 10 || r.upgraded ? 'fanfare' : 'star');
    else if (stage === 'done' && r.gp_awarded > 0 && !instant) {
      const tm = window.setTimeout(() => playSound('coin'), 250);
      return () => window.clearTimeout(tm);
    }
  }, [stage, r.step, r.upgraded, r.gp_awarded, instant]);

  // stage timer
  useEffect(() => {
    if (stage === 'done') return;
    if (stage === 'flipin') vibrate(30);
    const next = STAGES[STAGES.indexOf(stage) + 1];
    const skipCount = stage === 'flipin' && atk == null;
    const tm = window.setTimeout(() => setStage(skipCount ? 'stamp' : next), DURATION[stage as Exclude<Stage, 'done'>]);
    return () => window.clearTimeout(tm);
  }, [stage, atk]);

  // ATK counts up during "count"
  const raf = useRef(0);
  useEffect(() => {
    if (atk == null) return;
    if (stage !== 'count') {
      if (at(stage, 'stamp')) setShownAtk(atk);
      return;
    }
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / DURATION.count);
      setShownAtk(Math.round((atk * (1 - Math.pow(1 - p, 3))) / 10) * 10);
      if (p < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [stage, atk]);

  const skip = () => {
    if (stage !== 'done') {
      setStage('done');
      setShownAtk(atk);
    }
  };

  const playTier: Tier = r.tier === 'heritage' ? tierForStep(r.step, DEFAULT_SETTINGS.step_to_tier) : r.tier;
  const L = LIGHT[r.tier];
  const faceUp = at(stage, 'flipin');
  const done = stage === 'done';
  const cardId = r.card_id ?? r.card.id ?? (FIXTURE_MODE ? stationId : null);
  const quizGp = settings.data?.gp_sources.quiz ?? DEFAULT_SETTINGS.gp_sources.quiz;
  const checkinGp = settings.data?.gp_sources.checkin ?? DEFAULT_SETTINGS.gp_sources.checkin;
  const exp = brief.data?.progress.checkin?.expires_at;
  // play again: plays left today and the check-in still valid (until the brief answers, trust the play's plays_left)
  const checkinValid = !brief.data || (!!exp && Date.parse(exp) > Date.now());
  const canAgain = r.plays_left > 0 && checkinValid;

  // the card wrapper: design animations when shown at once, else the stage's own
  const wrapAnim = instant
    ? 'reveal 1.1s cubic-bezier(.2, .9, .3, 1) .3s both'
    : stage === 'down'
      ? 'pop .55s cubic-bezier(.3, 1.6, .5, 1) both'
      : stage === 'shake'
        ? 'bcqres-shake .75s ease-in-out both'
        : stage === 'light'
          ? 'bcqres-glow .45s ease-out both'
          : stage === 'flipout'
            ? 'bcqres-flipout .23s ease-in both'
            : stage === 'flipin'
              ? 'bcqres-flipin .42s ease-out both'
              : 'none';
  const showInfo = instant || at(stage, 'flipin');
  const showPills = instant || at(stage, 'stamp');

  return (
    <Shell tier={r.tier} sparks={at(stage, 'flipin')}>
      <div
        style={{
          position: 'relative',
          textAlign: 'center',
          visibility: showInfo ? 'visible' : 'hidden',
          animation: showInfo ? 'pop .6s cubic-bezier(.3, 1.6, .5, 1) both' : 'none',
        }}
      >
        <div style={titleStyle}>{t(TITLE_KEY[playTier])}</div>
        <div
          role="img"
          style={{ marginTop: 6, height: 25, display: 'flex', justifyContent: 'center', gap: 4 }}
          aria-label={t('result_level_n', { n: r.step })}
        >
          {Array.from({ length: 10 }, (_, i) => (
            <span
              key={i}
              style={{
                width: 18,
                height: 18,
                borderRadius: 5,
                background: i < r.step ? L.step : '#3A5466',
                border: `2px solid ${DARK}`,
                transform: 'rotate(45deg) scale(.8)',
              }}
            />
          ))}
        </div>
      </div>

      <div
        onClick={skip}
        style={{
          position: 'relative',
          animation: wrapAnim,
          ['--bcqres-light' as string]: L.glow,
          filter: !instant && at(stage, 'light') && !done ? `drop-shadow(0 0 22px ${L.glow})` : undefined,
        }}
      >
        {stage === 'light' ? (
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: 360,
              height: 360,
              margin: '-180px 0 0 -180px',
              borderRadius: '50%',
              background: `radial-gradient(circle, #FFFDF8, ${L.glow} 35%, transparent 70%)`,
              animation: 'bcqres-burst .45s ease-out both',
              pointerEvents: 'none',
            }}
          />
        ) : null}
        <div style={{ animation: done ? `float 3s ease-in-out ${instant ? '1.4s' : '0s'} infinite` : 'none' }}>
          {faceUp && done ? (
            // the reveal is over: drag to turn the card, tap to flip it (owner, 2026-12-10)
            <SpinCard sway={false}>
              {(face) => <PlantCard {...plantCardProps(r.card)} atk={r.card.tier === 'heritage' ? null : (shownAtk ?? r.card.atk)} side={face} width={CARD_W} />}
            </SpinCard>
          ) : faceUp ? (
            <PlantCard
              {...plantCardProps(r.card)}
              atk={r.card.tier === 'heritage' ? null : (shownAtk ?? r.card.atk)}
              width={CARD_W}
            />
          ) : (
            <PlantCard cardName={r.card.cardName} tier={r.card.tier} side="cover" width={CARD_W} />
          )}
        </div>
        {stage === 'stamp' ? (
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              display: 'inline-flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 4,
              padding: '8px 16px',
              borderRadius: 16,
              border: `4px solid ${L.stamp}`,
              background: 'rgba(14, 36, 25, 0.86)',
              color: L.stamp,
              fontWeight: 900,
              fontSize: 26,
              whiteSpace: 'nowrap',
              animation: 'bcqres-stamp 1.1s ease-out both',
              pointerEvents: 'none',
            }}
          >
            <TierSymbols tier={r.card.tier} size={22} color={L.stamp} />
            {t(TIER_LABEL_KEY[r.card.tier])}
          </span>
        ) : null}
      </div>

      <div
        role="status"
        style={{
          position: 'relative',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: 8,
          visibility: showPills ? 'visible' : 'hidden',
        }}
      >
        <span
          style={{
            ...pill('#E8C95A'),
            animation: showPills ? `pop .5s cubic-bezier(.3, 1.6, .5, 1) ${instant ? '1.3s' : '0s'} both` : 'none',
          }}
        >
          +{fmtNum(r.gp_awarded)} GP
        </span>
        {r.previous_step == null && checkinGp > 0 ? (
          <span
            style={{
              ...pill('#FFFDF8'),
              animation: showPills ? `pop .5s cubic-bezier(.3, 1.6, .5, 1) ${instant ? '1.5s' : '.15s'} both` : 'none',
            }}
          >
            {t('result_checkin_gp', { gp: fmtNum(checkinGp) })}
          </span>
        ) : null}
        {r.bonuses.map((b, i) => (
          <span
            key={b.kind + i}
            style={{
              ...pill('#F6EDCF'),
              animation: showPills
                ? `pop .5s cubic-bezier(.3, 1.6, .5, 1) ${(0.3 + i * 0.15).toFixed(2)}s both`
                : 'none',
            }}
          >
            {t(`result_bonus_${b.kind}`, { gp: fmtNum(b.gp), defaultValue: `+${fmtNum(b.gp)} GP` })}
          </span>
        ))}
      </div>
      {r.previous_step != null && showPills ? (
        <p
          style={{
            position: 'relative',
            margin: 0,
            textAlign: 'center',
            fontWeight: 800,
            fontSize: 16,
            color: '#CFE0D2',
          }}
        >
          {r.upgraded
            ? t('result_upgraded_from_n', { n: r.previous_step })
            : t('result_kept_best_n', { n: Math.max(r.previous_step, r.card.step ?? 0) })}
        </p>
      ) : null}

      <div
        style={{
          position: 'relative',
          marginTop: 'auto',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          visibility: showInfo ? 'visible' : 'hidden',
        }}
      >
        {r.quiz_available && cardId != null ? (
          <Link
            to={P.quiz(cardId)}
            style={{
              position: 'relative',
              overflow: 'hidden',
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              height: 64,
              borderRadius: 22,
              background: '#E8C95A',
              border: `3px solid ${DARK}`,
              boxShadow: `0 6px 0 ${DARK}`,
              color: INK,
              fontWeight: 900,
              fontSize: 22,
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
                background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.6), transparent)',
                animation: 'shine 2.4s ease-in-out infinite',
              }}
            />
            {t('result_bonus_question_gp', { gp: fmtNum(quizGp) })}
          </Link>
        ) : null}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: canAgain ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)',
            gap: 10,
          }}
        >
          {canAgain ? (
            <Link
              to={P.intro(stationId)}
              aria-label={`${t('result_again')} · ${t('result_plays_left_n', { n: r.plays_left })}`}
              style={bigBtn('#FFFDF8', INK)}
            >
              {t('result_again')} <span style={{ fontSize: 14, color: '#55685C' }}>({fmtNum(r.plays_left)})</span>
            </Link>
          ) : null}
          <Link to={R.MapScreen} style={bigBtn('#2F7D4A', '#FFFFFF')}>
            {t('common_map')}
          </Link>
        </div>
        {/* the design's 34 px "prototype" slot (not built, docs/11 A): the last station's way on, or the review note */}
        <div
          style={{
            minHeight: 38,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          {r.run_just_completed ? (
            <Link
              to={R.RunComplete}
              style={{
                ...bigBtn('#E8C95A', INK),
                height: 48,
                padding: '0 18px',
                width: '100%',
                boxSizing: 'border-box',
                borderRadius: 999,
              }}
            >
              {t('result_finish_run')}
            </Link>
          ) : null}
          {r.flagged ? (
            <p
              style={{
                margin: 0,
                padding: '6px 12px',
                borderRadius: 14,
                border: '2px dashed #CFE0D2',
                textAlign: 'center',
                fontWeight: 800,
                fontSize: 16,
                lineHeight: 1.35,
                color: '#CFE0D2',
              }}
            >
              {t('result_flagged')}
            </p>
          ) : null}
          {r.run_just_completed ? null : <DemoSlot page="result" />}
        </div>
      </div>
    </Shell>
  );
}

/** offline: the result waits in the queue (or the server refused it once sent) */
function Waiting({ refused }: { refused?: boolean }) {
  const { t } = useTranslation();
  return (
    <Shell tier="rare">
      <div
        style={{ position: 'relative', textAlign: 'center', animation: 'pop .6s cubic-bezier(.3, 1.6, .5, 1) both' }}
      >
        <div role="status" style={titleStyle}>
          {t(refused ? 'result_refused_title' : 'result_waiting_title')}
        </div>
      </div>
      <div style={{ position: 'relative', animation: 'float 3s ease-in-out infinite', opacity: refused ? 0.6 : 1 }}>
        <PlantCard cardName={t('station_mystery_card')} tier="common" side="cover" width={CARD_W} />
      </div>
      <p
        style={{
          position: 'relative',
          margin: 0,
          maxWidth: 340,
          textAlign: 'center',
          fontWeight: 800,
          fontSize: 18,
          lineHeight: 1.4,
          color: '#F7F2E6',
        }}
      >
        {t(refused ? 'result_refused_body' : 'result_waiting_body')}
      </p>
      <div
        style={{
          position: 'relative',
          marginTop: 'auto',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {refused ? (
          <Link to={R.Scanner} style={bigBtn('#FFFDF8', INK)}>
            {t('common_try_again')}
          </Link>
        ) : null}
        <Link to={R.MapScreen} style={bigBtn('#2F7D4A', '#FFFFFF')}>
          {t('common_map')}
        </Link>
      </div>
    </Shell>
  );
}
