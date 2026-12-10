// Fallback for station 7 · เก็บน้ำให้ถังทอง (design/screens/FBCamWater.dc.html). React DOM + requestAnimationFrame
// driving the fixed-step simulation in logic.ts. Buttons (touch / mouse / Tab + Enter), or keys: ← / O = open,
// → / C = close, Space = switch.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { GameHUD, fmtClock } from '@/components/GameHUD';
import { IMG } from '@/assets/manifest';
import { useCountdown } from '../_shared/timer';
import { EventDigest } from '../_shared/events';
import { hapticBad, hapticTap } from '../_shared/haptics';
import { playSound } from '../_shared/sound';
import type { GameProps } from '../_shared/mountReact';
import { BAND, DESIGN, advance, configFor, inBand, initState, isDay, phaseAt, resultOf, setOpen, type CamState } from './logic';

const chip: CSSProperties = { display: 'inline-flex', alignItems: 'center', height: 38, padding: '0 14px', borderRadius: 999, border: '3px solid #0E2419', fontWeight: 900, fontSize: 14 };

export function FbCamWaterGame(p: GameProps) {
  const { t } = useTranslation();
  const design = p.preset === 'design';
  const cfg = useMemo(() => configFor(p.params), [p.params]);
  const sim = useRef<CamState>(initState());
  const carry = useRef(0);
  const [, setFrame] = useState(0);
  const [over, setOver] = useState(false);
  const ended = useRef(false);
  const digest = useRef(new EventDigest());
  const wasIn = useRef(true);

  const finish = (timeUp: boolean) => {
    if (ended.current) return;
    ended.current = true;
    setOver(true);
    p.onEnd(resultOf(cfg, sim.current, clock.elapsedMs(), timeUp, digest.current.digest()));
  };
  const clock = useCountdown(cfg.seconds, !p.paused && !over, () => finish(true), design ? DESIGN.clock : undefined);

  useEffect(() => {
    if (design || p.paused || over) return;
    let raf = 0;
    let last: number | null = null;
    const loop = (now: number) => {
      if (last != null) {
        const r = advance(cfg, sim.current, carry.current, Math.min(250, now - last));
        sim.current = r.state;
        carry.current = r.carryMs;
        const ok = inBand(r.state.water);
        if (wasIn.current && !ok) {
          hapticBad();
          playSound('bad');
          digest.current.add('misses');
        }
        wasIn.current = ok;
      }
      last = now;
      setFrame((f) => (f + 1) % 1e9);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [design, p.paused, over, cfg]);

  const pick = (open: boolean) => {
    if (design || p.paused || ended.current) return;
    digest.current.tap();
    if (sim.current.open === open) return;
    sim.current = setOpen(sim.current, open);
    digest.current.add('toggles');
    hapticTap();
    playSound('tap');
    setFrame((f) => (f + 1) % 1e9);
  };

  useEffect(() => {
    if (design) return;
    const onDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const onButton = e.target instanceof HTMLElement && e.target.closest('button, a, input, select, textarea');
      let want: boolean | null = null;
      if (k === 'arrowleft' || k === 'o') want = true;
      else if (k === 'arrowright' || k === 'c') want = false;
      else if (e.code === 'Space' && !onButton) want = !sim.current.open;
      if (want == null) return;
      e.preventDefault();
      if (!e.repeat) pick(want);
    };
    window.addEventListener('keydown', onDown);
    return () => window.removeEventListener('keydown', onDown);
  });

  const s = sim.current;
  const day = design ? DESIGN.day : isDay(cfg, s.t);
  const open = design ? DESIGN.open : s.open;
  const water = design ? DESIGN.water : Math.round(s.water);
  const good = design || inBand(s.water);
  const phase = phaseAt(cfg, s.t);
  const urgent = !design && clock.left <= 10;
  const btn = (on: boolean): CSSProperties => ({
    height: 72,
    borderRadius: 22,
    border: '3px solid #0E2419',
    background: on ? '#2F7D4A' : '#FFFDF8',
    boxShadow: '0 6px 0 #0E2419',
    color: on ? '#FFFFFF' : '#1B3B2B',
    fontWeight: 900,
    fontSize: 22,
    fontFamily: 'inherit',
    animation: on ? 'pulse 1.4s ease-in-out infinite' : 'none',
  });

  return (
    <div lang={{ th: 'th', en: 'en', zh: 'zh-Hans' }[p.lang] ?? 'th'} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', height: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: 0, gap: 0 }}>
      <GameHUD score={t('fbcamwater_water_n', { n: water })} time={fmtClock(clock.left)} icon="drop" urgent={urgent} onPause={p.onPause} />
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', paddingBottom: 8 }}>
        <span style={{ ...chip, background: 'rgba(247, 242, 230, 0.14)', color: '#F7F2E6' }}>{t('fbcamwater_backup_game_station_7')}</span>
      </div>
      <div data-testid="cam-field" data-day={day ? 1 : 0} data-open={open ? 1 : 0} data-water={water} style={{ position: 'relative', flex: 1, margin: '0 10px', borderRadius: 26, border: '3px solid #0E2419', overflow: 'hidden', background: '#1D2B4A' }}>
        <img
          src={IMG.bg_nightdesert}
          alt={t(open ? 'fbcamwater_golden_barrel_cactus_pores_open' : 'fbcamwater_golden_barrel_cactus_pores_closed')}
          draggable={false}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: open ? undefined : 'saturate(.75)' }}
        />
        {/* daylight over the night picture */}
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'linear-gradient(#FFE9A8, #F7C98A 60%, #E8B27A)', mixBlendMode: 'soft-light', opacity: day ? 1 : 0, transition: 'opacity .6s' }} />
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'rgba(255, 236, 190, 0.35)', opacity: day ? 1 : 0, transition: 'opacity .6s' }} />
        {/* day sky + sun over the night sky (moon and stars) */}
        <div aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '62%', background: 'linear-gradient(#8FCBEB 0%, #BFE2F2 55%, rgba(247, 230, 184, 0) 100%)', opacity: day ? 1 : 0, transition: 'opacity .6s' }}>
          <span style={{ position: 'absolute', right: '16%', top: 70, width: 84, height: 84, borderRadius: '50%', background: '#FFD95A', border: '3px solid #E8B23A', boxShadow: '0 0 0 14px rgba(255, 217, 90, 0.35), 0 0 0 30px rgba(255, 217, 90, 0.18)' }} />
        </div>
        <div data-testid="cam-bar" role="img" aria-label={t(day ? 'fbcamwater_time_of_day_day' : 'fbcamwater_time_of_day_night')} style={{ position: 'absolute', left: 12, right: 12, top: 12, height: 34, borderRadius: 999, background: 'linear-gradient(90deg, #F7E6B8 0 50%, #3A4F7A 50% 100%)', border: '3px solid #0E2419' }}>
          <span
            style={{
              position: 'absolute',
              top: 2,
              width: 24,
              height: 24,
              borderRadius: '50%',
              background: '#F3E2A6',
              border: '3px solid #0E2419',
              boxSizing: 'border-box',
              ...(design ? { animation: 'sunmove 6s linear infinite' } : { left: `calc(${(phase * 100).toFixed(3)}% - ${(phase * 24).toFixed(2)}px)` }),
            }}
          />
        </div>
        <div role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={water} aria-label={t('fbcamwater_plant_water_n_percent', { n: water })} style={{ position: 'absolute', left: 14, bottom: 14, width: 50, height: 160, borderRadius: 16, background: '#FFFDF8', border: '3px solid #0E2419', overflow: 'hidden' }}>
          <span
            style={{
              position: 'absolute',
              left: 4,
              right: 4,
              bottom: 4,
              borderRadius: 10,
              background: good ? 'linear-gradient(#5FA8D3, #2B7FAE)' : 'linear-gradient(#E8836B, #C8553D)',
              ...(design ? { animation: 'fillup 3s ease-in-out infinite alternate' } : { height: `${water}%` }),
            }}
          />
          {design
            ? null
            : BAND.map((b) => <span key={b} aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, bottom: `${b}%`, borderTop: '2px dashed #1B3B2B', opacity: 0.55 }} />)}
        </div>
        <button
          type="button"
          onClick={() => finish(false)}
          style={{ position: 'absolute', right: 14, top: 14, boxSizing: 'content-box', height: 44, padding: '0 14px', borderRadius: 14, background: '#E8C95A', border: '3px solid #0E2419', boxShadow: '0 4px 0 #0E2419', color: '#1B3B2B', display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 16, fontFamily: 'inherit' }}
        >
          {t('common_result')}
        </button>
        <span style={{ position: 'absolute', right: 14, bottom: 14 }}>
          <span style={{ ...chip, background: '#FFFDF8', color: '#1B3B2B' }}>{t('fbcamwater_night_open_day_closed')}</span>
        </span>
      </div>
      <div style={{ padding: '12px 14px 22px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <button type="button" data-testid="cam-open" aria-pressed={open} onClick={() => pick(true)} style={btn(open)}>
          {t('fbcamwater_open_pores')}
        </button>
        <button type="button" data-testid="cam-close" aria-pressed={!open} onClick={() => pick(false)} style={btn(!open)}>
          {t('fbcamwater_close')}
        </button>
      </div>
    </div>
  );
}
