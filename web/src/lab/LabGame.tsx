// /lab/:gameId?mode=&lang=&fallback=0|1&seed= — play one game without a backend and see step / ATK / GP
// computed by the same shared rules as the server.
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { DEFAULT_SETTINGS, scorePlay, GAME_IDS, type GameId, type Lang, type Mode, type RawResult } from '@bcq/shared';
import { GameHost } from '@/games/GameHost';
import { hasGame } from '@/games/registry';
import { setLang } from '@/i18n';
import { VISUAL_MODE, FIXTURE_MODE } from '@/app/env';
import { labStationFor } from './labData';

const MODES: Mode[] = ['easy', 'medium', 'hard'];
const LANGS: Lang[] = ['th', 'en', 'zh'];

declare global {
  interface Window {
    __labResult?: RawResult & { step?: number };
  }
}

export default function LabGame() {
  const { gameId = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const mode = (MODES.includes(sp.get('mode') as Mode) ? sp.get('mode') : 'medium') as Mode;
  const lang = (LANGS.includes(sp.get('lang') as Lang) ? sp.get('lang') : 'th') as Lang;
  const noCam = sp.get('fallback') === '1';
  const seed = sp.get('seed') ? Number(sp.get('seed')) : undefined;
  const [runKey, setRunKey] = useState(0);
  const [walking, setWalking] = useState(false);
  const [noGyro, setNoGyro] = useState(false);
  const [result, setResult] = useState<RawResult | null>(null);
  const [fallbackMsg, setFallbackMsg] = useState<string | null>(null);
  // following the fallback link (/lab/<fallback>) keeps this component: clear the previous game's state
  useEffect(() => {
    setFallbackMsg(null);
    setResult(null);
  }, [gameId]);
  const baseParams = DEFAULT_SETTINGS.difficulty[gameId]?.[mode] ?? {};
  const [paramsText, setParamsText] = useState<string | null>(null);
  const params = useMemo(() => {
    try {
      return paramsText ? JSON.parse(paramsText) : baseParams;
    } catch {
      return baseParams;
    }
  }, [paramsText, baseParams]);

  if (!(GAME_IDS as readonly string[]).includes(gameId)) return <p style={{ padding: 20 }}>unknown game {gameId}</p>;
  const id = gameId as GameId;
  const st = labStationFor(id);
  if (!hasGame(id))
    return (
      <div style={{ padding: 20, fontFamily: 'Sarabun, sans-serif' }}>
        <p>เกม {id} ยังไม่ได้ทำ</p>
        <Link to="/lab">← /lab</Link>
      </div>
    );

  const set = (k: string, v: string | null) => {
    const n = new URLSearchParams(sp);
    if (v == null) n.delete(k);
    else n.set(k, v);
    setSp(n, { replace: true });
    setResult(null);
    setFallbackMsg(null);
  };

  const scoreOf = (raw: RawResult) => {
    try {
          const s = { ...DEFAULT_SETTINGS, difficulty: { ...DEFAULT_SETTINGS.difficulty, [id]: { ...DEFAULT_SETTINGS.difficulty[id], [mode]: params } } };
          return scorePlay(id, raw, mode, st.kind, s);
        } catch (e) {
          return { error: String(e) };
    }
  };
  const outcome = result ? scoreOf(result) : null;

  const host = fallbackMsg ? (
    <div data-testid="lab-fallback" style={{ padding: 24, color: '#F7F2E6', background: '#1B3B2B', minHeight: '100dvh', fontFamily: 'Prompt, sans-serif' }}>
      <h2>FallbackNotice</h2>
      <p>{fallbackMsg}</p>
      {st.fallback ? (
        <Link to={`/lab/${st.fallback}?mode=${mode}&lang=${lang}`} style={{ color: '#E8C95A', fontSize: 20 }}>
          → {st.fallback}
        </Link>
      ) : null}
    </div>
  ) : (
    <GameHost
      key={`${id}-${runKey}`}
      gameId={id}
      mode={mode}
      params={params}
      plant={st.plant}
      lang={lang}
      seed={seed}
      preset={FIXTURE_MODE ? 'design' : undefined}
      capabilities={noCam ? { camera: false, gyro: false } : noGyro ? { gyro: false } : undefined}
      walking={walking}
      runKey={runKey}
      onRestart={() => setRunKey((k) => k + 1)}
      onQuit={() => setRunKey((k) => k + 1)}
      onEnd={(raw) => {
        const o = scoreOf(raw);
        window.__labResult = { ...raw, step: o && 'step' in o ? o.step : undefined };
        setResult(raw);
      }}
      onFallback={(reason) => setFallbackMsg(reason)}
    />
  );

  if (VISUAL_MODE) return host;

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, padding: 12, background: '#0E2419', minHeight: '100dvh', fontFamily: 'Sarabun, sans-serif', color: '#F7F2E6' }}>
      <div style={{ width: 390, flexShrink: 0, height: 844, overflow: 'auto', border: '2px solid #55685C', borderRadius: 12, position: 'relative', transform: 'translateZ(0)' }}>{host}</div>
      <aside style={{ flex: '1 1 320px', maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 12, fontSize: 16 }}>
        <div>
          <Link to="/lab" style={{ color: '#E8C95A' }}>
            ← Game Lab
          </Link>
          <h1 style={{ margin: '6px 0', fontSize: 24 }}>
            {id} {st.station ? `· สถานี ${st.station}` : ''} {st.fallback ? `· สำรอง: ${st.fallback}` : ''}
          </h1>
        </div>
        <label>
          mode{' '}
          <select value={mode} onChange={(e) => set('mode', e.target.value)} style={{ fontSize: 16 }}>
            {MODES.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label>
          lang{' '}
          <select
            value={lang}
            onChange={(e) => {
              void setLang(e.target.value as Lang);
              set('lang', e.target.value);
            }}
            style={{ fontSize: 16 }}
          >
            {LANGS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label>
          <input type="checkbox" checked={noCam} onChange={(e) => set('fallback', e.target.checked ? '1' : null)} /> จำลองไม่มีกล้อง
        </label>
        <label>
          <input type="checkbox" checked={noGyro} onChange={(e) => setNoGyro(e.target.checked)} /> จำลองไม่มีไจโร
        </label>
        <label>
          <input type="checkbox" checked={walking} onChange={(e) => setWalking(e.target.checked)} /> จำลองการเดิน
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          ค่าความยาก (settings.difficulty.{id}.{mode})
          <textarea
            rows={6}
            defaultValue={JSON.stringify(baseParams, null, 2)}
            key={`${id}-${mode}`}
            onBlur={(e) => setParamsText(e.target.value)}
            style={{ fontFamily: 'monospace', fontSize: 14 }}
          />
        </label>
        <button type="button" onClick={() => { setResult(null); setRunKey((k) => k + 1); }} style={{ height: 48, fontSize: 16 }}>
          เริ่มใหม่
        </button>
        <section data-testid="lab-result" style={{ background: '#1B3B2B', borderRadius: 12, padding: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>ผล</h2>
          {result ? (
            <>
              <pre style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{JSON.stringify(result, null, 2)}</pre>
              <pre data-testid="lab-outcome" style={{ whiteSpace: 'pre-wrap', fontSize: 15, color: '#E8C95A' }}>
                {JSON.stringify(outcome, null, 2)}
              </pre>
            </>
          ) : (
            <p style={{ margin: 0, color: '#CFE0D2' }}>ยังไม่จบเกม</p>
          )}
        </section>
      </aside>
    </div>
  );
}
