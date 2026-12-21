import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { MODES, defaultGameBlock, sameJson, validateGameConfig, withReference } from '@bcq/shared';
import type {
  AdminConfigDraft,
  AdminConfigVersion,
  AdminGameConfigDetail,
  ConfigIssue,
  ConfigTarget,
  GameConfig,
  GameId,
  GameReference,
  Mode,
  ParamSpec,
} from '@bcq/shared';
import { isApiError } from '@/api/client';
import { usePublish, useSaveDraft } from '@/api/adminGameConfig';
import Choice from '../_shared/Choice';
import { ConfirmDialog } from '../_shared/Dialog';
import { C, GAME_TH, NUM, T, W } from '../_shared/ui';
import { Button, Field, Segmented } from '../_shared/kit';
import { Msg, ParamsTable, StepsTable, type Slot } from './ConfigTables';
import {
  EFFECTIVE_OPTIONS,
  choiceSamples,
  configChanges,
  configErrorText,
  fieldPath,
  gamesOf,
  invalidIssues,
  issueMap,
  pendingGames,
  rangeText,
  specsOf,
  thresholdPath,
  typedChoice,
  whenText,
  withoutPendingGames,
  type Effective,
} from './format';

export type Notify = (kind: 'ok' | 'err', text: string) => void;

export interface ConfigFormProps {
  target: ConfigTarget;
  detail: AdminGameConfigDetail;
  name: string;
  tester: boolean;
  shown: boolean;
  notify: Notify;
  onReset: () => Promise<void>;
  onPublished: (v: AdminConfigVersion, effective: Effective) => Promise<void>;
  onRefresh: () => Promise<AdminGameConfigDetail | undefined>;
}

const h2: CSSProperties = { margin: 0, fontWeight: W.black, fontSize: T.lg, lineHeight: 1.6, color: C.ink };
const muted: CSSProperties = { fontSize: T.sm, color: C.muted, lineHeight: 1.6 };
const divider: CSSProperties = { borderTop: `1px solid ${C.line}`, paddingTop: 20 };

function parseNumber(text: string, nullable: boolean): number | null {
  const s = text.replace(/[,\s]/g, '');
  if (s === '') return nullable ? null : NaN;
  return Number(s);
}

export function Keep({ children }: { children: ReactNode }) {
  return <span style={{ whiteSpace: 'nowrap' }}>{children}</span>;
}

interface Start {
  config: GameConfig;
  base_version_no: number;
  revision: number | null;
  warnings: ConfigIssue[];
  reference: GameReference;
}

function startOf(detail: AdminGameConfigDetail): Start {
  if (detail.draft) return detail.draft;
  const from = detail.pending ?? detail.live;
  return { config: from.config, base_version_no: from.version_no, revision: null, warnings: [], reference: {} };
}

export default function ConfigForm({
  target,
  detail,
  name,
  tester,
  shown,
  notify,
  onReset,
  onPublished,
  onRefresh,
}: ConfigFormProps) {
  const saveM = useSaveDraft();
  const publishM = usePublish();
  const [first] = useState(() => startOf(detail));
  const [cfg, setCfg] = useState<GameConfig>(first.config);
  const [saved, setSaved] = useState<GameConfig>(first.config);
  const [revision, setRevision] = useState<number | null>(first.revision);
  const [baseNo, setBaseNo] = useState(first.base_version_no);
  const [serverWarnings, setServerWarnings] = useState<ConfigIssue[]>(first.warnings);
  const [reference, setReference] = useState<GameReference>(first.reference);
  const [serverIssues, setServerIssues] = useState<ConfigIssue[]>([]);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const [showAll, setShowAll] = useState(false);
  const [formMsg, setFormMsg] = useState('');
  const [versionChanged, setVersionChanged] = useState(false);
  const [effective, setEffective] = useState<Effective>('midnight');
  const [askNow, setAskNow] = useState(false);
  const [ask, setAsk] = useState<'discard' | 'restart' | null>(null);
  const [resetError, setResetError] = useState('');
  const [working, setWorking] = useState(false);

  const { live, pending, draft } = detail;
  const dirty = !sameJson(cfg, saved);
  const latest = pending ?? live;
  const latestNo = latest.version_no;
  const stale = !working && (versionChanged || baseNo !== latestNo);
  const baseCfg = withReference(
    baseNo === live.version_no ? live.config : pending?.version_no === baseNo ? pending.config : saved,
    reference,
  );
  const check = validateGameConfig(cfg, baseCfg, detail.fallback_options);
  const issues = withoutPendingGames(check.issues, cfg);
  const changes = configChanges(cfg, live.config, (g) => specsOf(detail, g));
  const lost = configChanges(cfg, latest.config, (g) => specsOf(detail, g));
  const waiting = pendingGames(cfg);
  const isStation = detail.fallback_options.length > 0 || cfg.fallback_game !== null;
  const testerOnly = !tester && lost.some((c) => c.path.startsWith('step_rules.'));

  useEffect(() => {
    if (dirty || working || versionChanged) return;
    const next = startOf(detail);
    if (next.revision !== null && revision !== null && next.revision < revision) return;
    if (next.revision !== revision || next.base_version_no !== baseNo) adopt(next);
  }, [detail]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function adopt(d: Start) {
    setCfg(d.config);
    setSaved(d.config);
    setRevision(d.revision);
    setBaseNo(d.base_version_no);
    setServerWarnings(d.warnings);
    setReference(d.reference);
    setServerIssues([]);
    setTexts({});
  }

  const rendered = new Set<string>(isStation ? ['fallback_game'] : []);
  for (const g of gamesOf(cfg)) {
    const diff = cfg.difficulty[g];
    if (diff)
      for (const mode of MODES)
        for (const spec of specsOf(detail, g))
          if (diff[mode]?.[spec.key] !== undefined) rendered.add(fieldPath(g, mode, spec.key));
    const rule = cfg.step_rules[g];
    if (rule?.type === 'thresholds') for (const mode of MODES) rendered.add(thresholdPath(g, mode));
  }

  const errors = issueMap([...serverIssues, ...issues.filter((i) => showAll || touched.has(i.path))]);
  const savedWarnings = serverWarnings.filter(
    (w) => !rendered.has(w.path) || sameJson(valueAt(cfg, w.path), valueAt(saved, w.path)),
  );
  const warnings = issueMap([...check.warnings, ...savedWarnings]);
  const ranges = new Map(
    gamesOf(cfg).flatMap((g) =>
      specsOf(detail, g).flatMap((s) =>
        MODES.map((m): [string, string] => [fieldPath(g, m, s.key), rangeText({ ...s, unit: undefined })]),
      ),
    ),
  );

  function slotAt(path: string): Slot {
    const range = ranges.get(path);
    const e = errors.get(path);
    if (e) return { kind: 'error', text: range ? `ใส่ ${range}` : e };
    const w = warnings.get(path);
    if (!w) return null;
    return { kind: 'info', text: range ? `นอกช่วง ${range} ใช้ต่อได้` : `${w} ใช้ต่อได้` };
  }

  function gameSlot(g: GameId): Slot {
    const own = (p: string) =>
      !rendered.has(p) && (p.startsWith(`difficulty.${g}.`) || p.startsWith(`step_rules.${g}`));
    const e = [...errors.keys()].find(own);
    if (e) return { kind: 'error', text: errors.get(e) ?? '' };
    const w = [...warnings.keys()].find(own);
    if (w) return { kind: 'info', text: `${warnings.get(w)} ใช้ต่อได้` };
    if (waiting.includes(g)) return { kind: 'info', text: 'ค่าของเกมนี้จะคัดลอกมาจากสถานีอื่นที่ใช้อยู่ เมื่อกดบันทึกร่าง แล้วจึงแก้ได้' };
    return null;
  }

  const games = gamesOf(cfg);
  const stray = [...errors.entries()].find(
    ([p]) =>
      !rendered.has(p) && !games.some((g) => p.startsWith(`difficulty.${g}.`) || p.startsWith(`step_rules.${g}`)),
  );
  let formSlot: Slot = null;
  if (formMsg) formSlot = { kind: 'error', text: formMsg };
  else if (stray) formSlot = { kind: 'error', text: stray[1] };
  else if (stale) formSlot = { kind: 'error', text: staleText(baseNo, latestNo) };
  else if (testerOnly) formSlot = { kind: 'error', text: TESTER_ONLY };
  else if (pending)
    formSlot = {
      kind: 'info',
      text: `ฉบับที่ ${pending.version_no} รอมีผล ${whenText(pending.effective_at)} เผยแพร่ค่าใหม่ได้หลังจากนั้น หรือยกเลิกฉบับที่รอมีผลก่อน`,
    };

  function update(fn: (next: GameConfig) => void) {
    const next = structuredClone(cfg);
    fn(next);
    setCfg(next);
    setFormMsg('');
  }

  const touch = (path: string) => setTouched((t) => (t.has(path) ? t : new Set(t).add(path)));

  function setParam(g: GameId, mode: Mode, key: string, value: number | string | boolean | null) {
    update((next) => {
      const row = next.difficulty[g]?.[mode];
      if (row) row[key] = value;
    });
    setServerIssues((list) => list.filter((i) => i.path !== fieldPath(g, mode, key)));
  }

  function setNumber(g: GameId, mode: Mode, spec: ParamSpec, text: string) {
    setTexts((t) => ({ ...t, [fieldPath(g, mode, spec.key)]: text }));
    setParam(g, mode, spec.key, parseNumber(text, Boolean(spec.nullable)));
  }

  function setChoice(g: GameId, mode: Mode, spec: ParamSpec, value: string) {
    touch(fieldPath(g, mode, spec.key));
    const samples = [
      ...choiceSamples(g, spec.key, [saved, live.config, pending?.config]),
      ...MODES.map((m) => defaultGameBlock(g).difficulty[m]?.[spec.key]),
    ];
    setParam(g, mode, spec.key, typedChoice(value, samples));
  }

  function setScore(g: GameId, mode: Mode, step: number, text: string) {
    setTexts((t) => ({ ...t, [`${thresholdPath(g, mode)}.${step}`]: text }));
    update((next) => {
      const rule = next.step_rules[g];
      if (rule?.type === 'thresholds') rule.thresholds[mode][step] = parseNumber(text, false) ?? NaN;
    });
  }

  function setFallback(g: GameId) {
    const old = cfg.fallback_game;
    update((next) => {
      if (old && old !== next.game) {
        delete next.difficulty[old];
        delete next.step_rules[old];
      }
      next.fallback_game = g;
      const src = [saved, baseCfg, live.config, pending?.config].find((c) => c?.difficulty[g] && c.step_rules[g]);
      if (src?.difficulty[g] && src.step_rules[g]) {
        next.difficulty[g] = structuredClone(src.difficulty[g]);
        next.step_rules[g] = structuredClone(src.step_rules[g]);
      }
    });
    setTexts((t) => Object.fromEntries(Object.entries(t).filter(([p]) => !old || !p.includes(`.${old}.`))));
  }

  function blocked(): boolean {
    if (!issues.length) return false;
    setShowAll(true);
    setFormMsg(`ยังมีค่าที่ใช้ไม่ได้ ${issues.length} ช่อง แก้ตามข้อความใต้ช่องก่อน`);
    return true;
  }

  async function draftGone() {
    const fresh = await onRefresh().catch(() => undefined);
    const from = fresh ? (fresh.pending ?? fresh.live) : latest;
    if (from.version_no !== baseNo) {
      setVersionChanged(true);
      return;
    }
    setSaved(from.config);
    setRevision(null);
    setFormMsg('มีคนทิ้งร่างนี้ไปแล้ว กดบันทึกร่างเพื่อเริ่มร่างใหม่จากค่าที่กรอกไว้');
  }

  async function fail(e: unknown) {
    if (isApiError(e, 'DRAFT_CHANGED')) {
      const d = (e.details as { draft?: AdminConfigDraft | null } | undefined)?.draft;
      if (!d) return draftGone();
      adopt(d);
    }
    if (isApiError(e, 'VERSION_CHANGED')) setVersionChanged(true);
    if (isApiError(e, 'CONFIG_INVALID')) {
      setServerIssues(invalidIssues(e));
      setShowAll(true);
    }
    setFormMsg(isApiError(e, 'ADMIN_ONLY') ? TESTER_ONLY : configErrorText(e));
  }

  async function saveNow(): Promise<AdminConfigDraft | null> {
    try {
      const d = await saveM.mutateAsync({ target, body: { config: cfg, revision } });
      adopt(d);
      return d;
    } catch (e) {
      await fail(e);
      return null;
    }
  }

  async function save() {
    if (working || blocked()) return;
    setFormMsg('');
    setWorking(true);
    const d = await saveNow();
    setWorking(false);
    if (d) notify('ok', 'บันทึกร่างแล้ว ผู้เล่นยังไม่เห็นจนกว่าจะกดเผยแพร่');
  }

  async function publish(eff: Effective) {
    if (working || blocked()) return;
    setFormMsg('');
    setWorking(true);
    try {
      let base = baseNo;
      let rev = revision;
      if (dirty || rev === null) {
        const d = await saveNow();
        if (!d) return;
        base = d.base_version_no;
        rev = d.revision;
      }
      const v = await publishM.mutateAsync({ target, body: { base_version_no: base, revision: rev, effective: eff } });
      await onPublished(v, eff);
    } catch (e) {
      await fail(e);
    } finally {
      setWorking(false);
      setAskNow(false);
    }
  }

  function askPublish() {
    if (working || blocked()) return;
    if (effective === 'now') setAskNow(true);
    else void publish('midnight');
  }

  async function reset() {
    setResetError('');
    setWorking(true);
    try {
      await onReset();
      setAsk(null);
    } catch (e) {
      setResetError(configErrorText(e));
    } finally {
      setWorking(false);
    }
  }

  function gameTables(g: GameId, i: number) {
    const rule = cfg.step_rules[g];
    const even =
      rule?.type === 'thresholds' && MODES.every((m) => sameJson(rule.thresholds[m], rule.thresholds[MODES[0]]));
    const who = tester ? 'พนักงานเห็นตัวเลขแต่แก้ไม่ได้' : 'แก้ได้เฉพาะทีม tester';
    const note =
      rule?.type === 'thresholds'
        ? `${even ? 'ทั้งสามระดับใช้เกณฑ์เดียวกัน ' : ''}${who}`
        : 'วิธีให้ขั้นของเกมนี้ผูกกับวิธีคิดคะแนนของเกม แก้จากหน้านี้ไม่ได้';
    const slot = gameSlot(g);
    return (
      <section
        key={g}
        aria-label={`${i === 0 ? 'เกมหลัก' : 'เกมสำรอง'} ${GAME_TH[g]}`}
        style={{ ...(i > 0 ? divider : null), display: 'flex', flexDirection: 'column', gap: 16 }}
      >
        {i > 0 ? (
          <div>
            <h2 style={h2}>เกมสำรอง: {GAME_TH[g]}</h2>
            <div style={muted}>ผู้เล่นได้เกมนี้เมื่อกล้องใช้ไม่ได้ หรือเมื่อเปิดสวิตช์ใช้เกมสำรอง</div>
          </div>
        ) : null}
        {slot ? <Msg slot={slot} /> : null}
        <ParamsTable
          game={g}
          specs={specsOf(detail, g)}
          cfg={cfg}
          live={live.config}
          busy={working}
          texts={texts}
          slotAt={slotAt}
          onNumber={(mode, spec, text) => setNumber(g, mode, spec, text)}
          onChoice={(mode, spec, value) => setChoice(g, mode, spec, value)}
          onBool={(mode, spec, value) => setParam(g, mode, spec.key, value)}
          onLeave={touch}
        />
        {cfg.difficulty[g] ? (
          <div
            data-tour={shown && i === 0 ? 'score-levels' : undefined}
            style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
          >
            <div>
              {i === 0 ? (
                <h2 style={h2}>คะแนนที่ต้องได้ในแต่ละขั้น</h2>
              ) : (
                <h3 style={{ ...h2, fontSize: T.md }}>คะแนนที่ต้องได้ในแต่ละขั้นของเกมสำรอง</h3>
              )}
              <div style={muted}>{note}</div>
            </div>
            <StepsTable
              game={g}
              rule={rule}
              tester={tester}
              busy={working}
              texts={texts}
              slotAt={slotAt}
              onScore={(mode, step, text) => setScore(g, mode, step, text)}
              onLeave={touch}
            />
          </div>
        ) : null}
      </section>
    );
  }

  const fallbackOptions = [...detail.fallback_options];
  if (cfg.fallback_game && !fallbackOptions.includes(cfg.fallback_game)) fallbackOptions.unshift(cfg.fallback_game);
  const fallbackSlot = slotAt('fallback_game');
  const fallbackWas = live.config.fallback_game;
  const same = pending ? 'ตรงกับฉบับที่รอมีผล' : 'ตรงกับค่าที่ใช้อยู่ตอนนี้';
  const state = dirty ? 'มีการแก้ที่ยังไม่บันทึก' : draft ? `ร่างบันทึก ${whenText(draft.updated_at)}` : same;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {isStation ? (
        <Field label="เกมสำรองเมื่อเกมหลักใช้ไม่ได้" error={fallbackSlot?.kind === 'error' ? fallbackSlot.text : undefined}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px' }}>
            <Choice<GameId>
              label="เกมสำรองเมื่อเกมหลักใช้ไม่ได้"
              value={cfg.fallback_game ?? fallbackOptions[0]}
              disabled={working}
              options={fallbackOptions.map((g) => ({ value: g, label: GAME_TH[g] }))}
              onChange={setFallback}
              style={{ width: 280, maxWidth: '100%' }}
            />
            {cfg.fallback_game !== fallbackWas ? (
              <span style={{ ...muted, whiteSpace: 'nowrap' }}>เดิม {fallbackWas ? GAME_TH[fallbackWas] : 'ไม่มี'}</span>
            ) : null}
          </div>
        </Field>
      ) : null}

      {games.map(gameTables)}

      <Msg slot={formSlot} />
      <div
        data-tour={shown ? 'save' : undefined}
        style={{
          ...divider,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px 24px',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 8px' }}>
          <span style={{ fontSize: T.md, color: C.label, lineHeight: 1.6, minWidth: 220, ...NUM }}>{state}</span>
          <Button
            variant="ghost"
            disabled={working || !draft}
            onClick={() => setAsk('discard')}
            style={draft ? undefined : { visibility: 'hidden' }}
          >
            ทิ้งร่าง
          </Button>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: T.md, color: C.label, lineHeight: 1.6 }}>ให้มีผล</span>
          <Segmented<Effective>
            label="ให้มีผล"
            value={effective}
            options={EFFECTIVE_OPTIONS}
            onChange={(v) => !working && setEffective(v)}
          />
          <Button disabled={working || !dirty || testerOnly} onClick={() => void save()}>
            บันทึกร่าง
          </Button>
          {stale ? (
            <Button variant="primary" disabled={working} onClick={() => setAsk('restart')}>
              เริ่มใหม่จากฉบับล่าสุด
            </Button>
          ) : (
            <Button
              variant="primary"
              busy={working}
              disabled={working || pending !== null || testerOnly || (!dirty && revision === null)}
              onClick={askPublish}
            >
              เผยแพร่
            </Button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={askNow}
        title="เผยแพร่ทันที?"
        body={
          <>
            ค่าใหม่ของ {name} มีผลทันที<Keep>กับผู้เล่น</Keep>ที่
            {isStation ? (
              <>
                สแกนสถานีหลังจากนี้ <Keep>ผู้เล่น</Keep>ที่สแกนสถานีไปแล้วยังเล่นด้วยค่าเดิม
                <Keep>จนเช็กอินหมดอายุ</Keep>
              </>
            ) : (
              'เริ่มเล่นหลังจากนี้ ผู้เล่นที่เริ่มเล่นไปแล้วยังเล่นด้วยค่าเดิมจนจบรอบนั้น'
            )}
          </>
        }
        confirmLabel="เผยแพร่ทันที"
        busy={working}
        onConfirm={() => void publish('now')}
        onClose={() => !working && setAskNow(false)}
      />
      <ConfirmDialog
        open={ask !== null}
        title={ask === 'restart' ? `เริ่มใหม่จากฉบับที่ ${latestNo}?` : 'ทิ้งร่างนี้?'}
        body={
          ask === 'restart' ? (
            <>
              ค่าที่แก้ไว้ของ {name} ({lost.length} ช่องที่ต่างจากฉบับที่ {latestNo}) จะหายและเอากลับมาไม่ได้ แล้วแก้ต่อจากค่าของฉบับที่{' '}
              {latestNo}
            </>
          ) : (
            <>
              ค่าที่แก้ไว้ในร่างของ {name} ทั้งหมด ({changes.length} ช่องที่ต่างจากค่าที่ใช้อยู่) จะหายและเอากลับมาไม่ได้ ผู้เล่นยังได้ค่าเดิม
            </>
          )
        }
        confirmLabel={ask === 'restart' ? 'ทิ้งค่าที่แก้แล้วเริ่มใหม่' : 'ทิ้งร่าง'}
        danger
        busy={working}
        error={<Msg slot={resetError ? { kind: 'error', text: resetError } : null} />}
        onConfirm={() => void reset()}
        onClose={() => {
          if (working) return;
          setAsk(null);
          setResetError('');
        }}
      />
    </div>
  );
}

const TESTER_ONLY = 'มีเกณฑ์คะแนนที่ทีม tester แก้ไว้ในร่างนี้ ให้ทีม tester เป็นคนเผยแพร่ หรือทิ้งร่างนี้ก่อนแล้วแก้ค่าอื่น';

function staleText(baseNo: number, latestNo: number): string {
  if (baseNo > latestNo)
    return `ฉบับที่ ${baseNo} ที่ร่างนี้คัดลอกมาถูกยกเลิกแล้ว ร่างนี้จึงเผยแพร่ไม่ได้ กดเริ่มใหม่จากฉบับล่าสุด (ฉบับที่ ${latestNo}) แล้วแก้ค่าอีกครั้ง`;
  if (baseNo < latestNo)
    return `มีคนเผยแพร่ฉบับที่ ${latestNo} หลังจากร่างนี้สร้างจากฉบับที่ ${baseNo} ร่างนี้จึงเผยแพร่ไม่ได้ กดเริ่มใหม่จากฉบับล่าสุดแล้วแก้ค่าอีกครั้ง`;
  return 'มีคนเผยแพร่ฉบับใหม่ไปก่อนแล้ว ร่างนี้สร้างจากฉบับเก่า เริ่มใหม่จากฉบับล่าสุด';
}

function valueAt(cfg: GameConfig, path: string): unknown {
  let cur: unknown = cfg;
  for (const part of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}
