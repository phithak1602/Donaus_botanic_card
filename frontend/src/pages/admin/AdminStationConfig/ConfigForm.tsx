import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { MODES, defaultGameBlock, sameJson, validateGameConfig, withReference } from '@bcq/shared';
import type {
  AdminConfigDraft,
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
import { useDiscardDraft, usePublish, useSaveDraft } from '@/api/adminGameConfig';
import Choice from '../_shared/Choice';
import { ConfirmDialog } from '../_shared/Dialog';
import { C, GAME_TH, MODE_TH, NUM, T, W } from '../_shared/ui';
import { Button, Card, Field, inputStyle } from '../_shared/kit';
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
  stepRuleText,
  thresholdPath,
  typedChoice,
  valueText,
  whenText,
  withoutPendingGames,
  type Effective,
} from './format';

export type Notify = (kind: 'ok' | 'err', text: string) => void;

export interface ConfigFormProps {
  target: ConfigTarget;
  detail: AdminGameConfigDetail;
  draft: AdminConfigDraft;
  notify: Notify;
  restarting: boolean;
  onRestart: () => Promise<void>;
  onRefresh: () => Promise<AdminGameConfigDetail | undefined>;
  onHold: (draft: AdminConfigDraft | null) => void;
}

type Slot = { kind: 'error' | 'warn' | 'info'; text: string } | null;

const LINE = 23;
const NOTE_MAX = 255;
const h3: CSSProperties = { margin: 0, fontWeight: W.black, fontSize: T.md, lineHeight: 1.6, color: C.ink };
const muted: CSSProperties = { fontSize: T.xs, color: C.muted, lineHeight: 1.6 };
const divider: CSSProperties = { borderTop: `1px solid ${C.line}`, paddingTop: 16 };
const numInput: CSSProperties = { ...inputStyle, ...NUM, height: 40, textAlign: 'right' };
const same = sameJson;
const BOOL_OPTIONS = [
  { value: 'true', label: 'มี' },
  { value: 'false', label: 'ไม่มี' },
];

function parseNumber(text: string, nullable: boolean): number | null {
  const s = text.replace(/[,\s]/g, '');
  if (s === '') return nullable ? null : NaN;
  return Number(s);
}

function Msg({ slot, lines = 1 }: { slot: Slot; lines?: number }) {
  const color = slot?.kind === 'error' ? C.danger : slot?.kind === 'warn' ? C.warnFg : C.muted;
  return (
    <div
      role={slot?.kind === 'error' ? 'alert' : undefined}
      style={{ minHeight: lines * LINE, fontSize: T.xs, fontWeight: W.strong, lineHeight: 1.6, color }}
    >
      {slot?.text ?? ''}
    </div>
  );
}

const edge = (slot: Slot) => `1px solid ${slot?.kind === 'error' ? C.danger : C.field}`;

export function Keep({ children }: { children: ReactNode }) {
  return <span style={{ whiteSpace: 'nowrap' }}>{children}</span>;
}

function Was({ text }: { text: string }) {
  return <span style={{ ...muted, ...NUM, whiteSpace: 'nowrap' }}>{text}</span>;
}

export default function ConfigForm({
  target,
  detail,
  draft,
  notify,
  restarting,
  onRestart,
  onRefresh,
  onHold,
}: ConfigFormProps) {
  const saveM = useSaveDraft();
  const publishM = usePublish();
  const discardM = useDiscardDraft();
  const [cfg, setCfg] = useState<GameConfig>(draft.config);
  const [saved, setSaved] = useState<GameConfig>(draft.config);
  const [revision, setRevision] = useState<number | null>(draft.revision);
  const [baseNo, setBaseNo] = useState(draft.base_version_no);
  const [stamp, setStamp] = useState({ at: draft.updated_at, by: draft.updated_by_name });
  const [serverWarnings, setServerWarnings] = useState<ConfigIssue[]>(draft.warnings);
  const [reference, setReference] = useState<GameReference>(draft.reference);
  const [serverIssues, setServerIssues] = useState<ConfigIssue[]>([]);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const [showAll, setShowAll] = useState(false);
  const [formMsg, setFormMsg] = useState('');
  const [versionChanged, setVersionChanged] = useState(false);
  const [effective, setEffective] = useState<Effective>('midnight');
  const [note, setNote] = useState('');
  const [askNow, setAskNow] = useState(false);
  const [askDiscard, setAskDiscard] = useState(false);
  const [askRestart, setAskRestart] = useState(false);
  const [working, setWorking] = useState(false);

  const live = detail.live;
  const pending = detail.pending;
  const name = detail.name_th;
  const dirty = revision === null || !same(cfg, saved);
  const busy = working || restarting || saveM.isPending || publishM.isPending || discardM.isPending;
  const latest = pending ?? live;
  const latestNo = latest.version_no;
  const stale = versionChanged || baseNo !== latestNo;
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

  useEffect(() => {
    if (draft.revision > (revision ?? -1) && !dirty && !busy) adopt(draft);
  }, [draft.revision]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function adopt(d: AdminConfigDraft) {
    setCfg(d.config);
    setSaved(d.config);
    setRevision(d.revision);
    setBaseNo(d.base_version_no);
    setStamp({ at: d.updated_at, by: d.updated_by_name });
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
    (w) => !rendered.has(w.path) || same(valueAt(cfg, w.path), valueAt(saved, w.path)),
  );
  const warnings = issueMap([...check.warnings, ...savedWarnings]);

  function slotAt(path: string): Slot {
    const e = errors.get(path);
    if (e) return { kind: 'error', text: e };
    const w = warnings.get(path);
    return w ? { kind: 'warn', text: `${w} (ค่าเดิม ใช้ต่อได้)` } : null;
  }

  function gameSlot(g: GameId): Slot {
    const own = (p: string) =>
      !rendered.has(p) && (p.startsWith(`difficulty.${g}.`) || p.startsWith(`step_rules.${g}`));
    const e = [...errors.keys()].find(own);
    if (e) return { kind: 'error', text: errors.get(e) ?? '' };
    const w = [...warnings.keys()].find(own);
    if (w) return { kind: 'warn', text: `${warnings.get(w)} (ค่าเดิม ใช้ต่อได้)` };
    if (waiting.includes(g)) return { kind: 'info', text: 'ค่าของเกมนี้คัดลอกจากด่านอื่นที่ใช้เกมนี้อยู่ เมื่อกดบันทึกร่าง แล้วจึงแก้ได้' };
    return null;
  }

  const games = gamesOf(cfg);
  const stray = [...errors.entries()].find(
    ([p]) =>
      !rendered.has(p) && !games.some((g) => p.startsWith(`difficulty.${g}.`) || p.startsWith(`step_rules.${g}`)),
  );
  const formSlot: Slot = formMsg
    ? { kind: 'error', text: formMsg }
    : stray
      ? { kind: 'error', text: stray[1] }
      : stale
        ? { kind: 'error', text: staleText(baseNo, latestNo) }
        : pending
          ? {
              kind: 'info',
              text: `ร่างนี้ต่อจากฉบับที่ ${pending.version_no} ที่รอมีผล ${whenText(pending.effective_at)} เผยแพร่ร่างนี้ได้หลังฉบับที่ ${pending.version_no} มีผล ถ้ายกเลิกฉบับที่ ${pending.version_no} ต้องเริ่มร่างใหม่จากฉบับที่ ${live.version_no}`,
            }
          : null;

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

  function setThreshold(g: GameId, mode: Mode, i: number, value: number) {
    update((next) => {
      const rule = next.step_rules[g];
      if (rule?.type === 'thresholds') rule.thresholds[mode][i] = value;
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
    onHold(draft);
    const fresh = await onRefresh().catch(() => undefined);
    const freshNo = fresh ? (fresh.pending ?? fresh.live).version_no : latestNo;
    if (freshNo !== baseNo) {
      setVersionChanged(true);
      return;
    }
    setRevision(null);
    setFormMsg('มีคนทิ้งร่างนี้ไปแล้ว กดบันทึกร่างเพื่อเริ่มร่างใหม่จากค่าที่กรอกไว้');
  }

  async function fail(e: unknown) {
    if (isApiError(e, 'DRAFT_CHANGED')) {
      const d = (e.details as { draft?: AdminConfigDraft | null } | undefined)?.draft;
      if (d) {
        adopt(d);
        setFormMsg(configErrorText(e));
      } else {
        await draftGone();
      }
      return;
    }
    if (isApiError(e, 'VERSION_CHANGED')) setVersionChanged(true);
    if (isApiError(e, 'CONFIG_INVALID')) {
      setServerIssues(invalidIssues(e));
      setShowAll(true);
    }
    setFormMsg(configErrorText(e));
  }

  async function saveNow(): Promise<AdminConfigDraft | null> {
    try {
      const d = await saveM.mutateAsync({ target, body: { config: cfg, revision } });
      adopt(d);
      onHold(null);
      return d;
    } catch (e) {
      await fail(e);
      return null;
    }
  }

  async function save() {
    if (busy || blocked()) return;
    setFormMsg('');
    setWorking(true);
    const d = await saveNow();
    setWorking(false);
    if (d) notify('ok', 'บันทึกร่างแล้ว ยังไม่มีผลกับผู้เล่นจนกว่าจะเผยแพร่');
  }

  async function publish(eff: Effective) {
    if (busy || blocked()) return;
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
      const text = note.trim();
      const v = await publishM.mutateAsync({
        target,
        body: { base_version_no: base, revision: rev, effective: eff, ...(text ? { note: text } : {}) },
      });
      onHold(null);
      notify('ok', `เผยแพร่ฉบับที่ ${v.version_no} แล้ว มีผล${eff === 'now' ? 'ทันที' : ` ${whenText(v.effective_at)}`}`);
    } catch (e) {
      await fail(e);
    } finally {
      setWorking(false);
      setAskNow(false);
    }
  }

  function askPublish() {
    if (busy || blocked()) return;
    if (effective === 'now') setAskNow(true);
    else void publish('midnight');
  }

  async function restart() {
    await onRestart();
    setAskRestart(false);
  }

  function discard() {
    discardM.mutate(
      { target },
      {
        onSuccess: () => {
          setAskDiscard(false);
          onHold(null);
          notify('ok', `ทิ้งร่างแล้ว ${name} ยังใช้ฉบับที่ ${live.version_no} เหมือนเดิม`);
        },
      },
    );
  }

  function numberCell(g: GameId, mode: Mode, spec: ParamSpec & { kind: 'number' }, v: number | null) {
    const path = fieldPath(g, mode, spec.key);
    const shown = texts[path] ?? (v === null || Number.isNaN(v) ? '' : String(v));
    const slot = slotAt(path);
    return (
      <>
        <input
          aria-label={`${spec.label} ${MODE_TH[mode]} ${GAME_TH[g]}`}
          aria-invalid={slot?.kind === 'error' || undefined}
          inputMode="decimal"
          value={shown}
          disabled={busy}
          onChange={(e) => {
            const text = e.target.value;
            setTexts((t) => ({ ...t, [path]: text }));
            setParam(g, mode, spec.key, parseNumber(text, Boolean(spec.nullable)));
          }}
          onBlur={() => touch(path)}
          style={{ ...numInput, width: 96, border: edge(slot) }}
        />
        {spec.unit ? <span style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>{spec.unit}</span> : null}
      </>
    );
  }

  function choiceCell(g: GameId, mode: Mode, spec: ParamSpec, v: string | number | boolean | null) {
    const label = `${spec.label} ${MODE_TH[mode]} ${GAME_TH[g]}`;
    const options =
      spec.kind === 'bool' ? BOOL_OPTIONS : spec.kind === 'choice' ? spec.options.map((o) => ({ ...o })) : [];
    const current = String(v);
    if (!options.some((o) => o.value === current)) options.push({ value: current, label: `${current} (ค่าเดิม)` });
    return (
      <Choice<string>
        label={label}
        value={current}
        disabled={busy}
        options={options}
        style={{ width: 150, height: 40, fontSize: T.sm }}
        onChange={(x) => {
          touch(fieldPath(g, mode, spec.key));
          if (spec.kind === 'bool') return setParam(g, mode, spec.key, x === 'true');
          const samples = [
            ...choiceSamples(g, spec.key, [saved, live.config, pending?.config, draft.config]),
            ...MODES.map((m) => defaultGameBlock(g).difficulty[m]?.[spec.key]),
          ];
          setParam(g, mode, spec.key, typedChoice(x, samples));
        }}
      />
    );
  }

  function paramCell(g: GameId, mode: Mode, spec: ParamSpec): ReactNode {
    const v = cfg.difficulty[g]?.[mode]?.[spec.key];
    if (v === undefined) return <span style={{ ...muted, lineHeight: '40px' }}>ไม่ใช้ในระดับนี้</span>;
    const path = fieldPath(g, mode, spec.key);
    const liveBlock = live.config.difficulty[g];
    const was = liveBlock?.[mode]?.[spec.key];
    const changed = liveBlock !== undefined && !same(v, was);
    const control = spec.locked ? (
      <span style={{ fontSize: T.sm, color: C.label, lineHeight: '40px', ...NUM }}>{valueText(spec, v)}</span>
    ) : spec.kind === 'number' && (typeof v === 'number' || v === null) ? (
      numberCell(g, mode, spec, v)
    ) : (
      choiceCell(g, mode, spec, v)
    );
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 40 }}>
          {control}
          {changed ? <Was text={`เดิม ${valueText(spec, was)}`} /> : null}
        </div>
        <Msg slot={slotAt(path)} lines={2} />
      </div>
    );
  }

  function thresholdsBlock(g: GameId) {
    const rule = cfg.step_rules[g];
    if (rule?.type !== 'thresholds')
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ fontSize: T.sm, color: C.label, lineHeight: 1.6 }}>การให้ขั้น: {stepRuleText(rule, g)}</div>
          <div style={muted}>วิธีให้ขั้นของเกมนี้ผูกกับวิธีคิดคะแนนของเกม แก้จากหน้านี้ไม่ได้</div>
        </div>
      );
    const liveRule = live.config.step_rules[g];
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div>
          <div style={{ fontSize: T.sm, fontWeight: W.strong, color: C.label, lineHeight: 1.6 }}>เกณฑ์คะแนนแต่ละขั้น</div>
          <div style={muted}>คะแนนที่ต้องได้เพื่อถึงขั้น 1 ถึง 10 ต้องมากกว่า 0 และเรียงจากน้อยไปมาก</div>
        </div>
        {MODES.map((mode) => {
          const path = thresholdPath(g, mode);
          const list = rule.thresholds[mode] ?? [];
          const was = liveRule?.type === 'thresholds' ? liveRule.thresholds[mode] : undefined;
          const changed = was !== undefined && !same(list, was);
          const slot = slotAt(path);
          return (
            <div key={mode} style={{ display: 'grid', gridTemplateColumns: '96px minmax(0, 1fr)', gap: 12 }}>
              <div style={{ fontSize: T.sm, color: C.label, lineHeight: '40px' }}>{MODE_TH[mode]}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {list.map((n, i) => {
                    const key = `${path}.${i}`;
                    return (
                      <input
                        key={i}
                        aria-label={`เกณฑ์ขั้น ${i + 1} ${MODE_TH[mode]} ${GAME_TH[g]}`}
                        aria-invalid={slot?.kind === 'error' || undefined}
                        inputMode="decimal"
                        disabled={busy}
                        value={texts[key] ?? (Number.isFinite(n) ? String(n) : '')}
                        onChange={(e) => {
                          const text = e.target.value;
                          setTexts((t) => ({ ...t, [key]: text }));
                          setThreshold(g, mode, i, parseNumber(text, false) ?? NaN);
                        }}
                        onBlur={() => touch(path)}
                        style={{
                          ...numInput,
                          width: 72,
                          padding: '0 8px',
                          border: edge(slot),
                        }}
                      />
                    );
                  })}
                </div>
                <div style={{ ...muted, ...NUM, minHeight: LINE }}>
                  {changed ? `เดิม ${was.map((x) => String(x)).join(' ')}` : ''}
                </div>
                <Msg slot={slot} />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  function gameSection(g: GameId, i: number) {
    const specs = specsOf(detail, g);
    const block = cfg.difficulty[g];
    const used = specs.filter((s) => block && MODES.some((m) => block[m]?.[s.key] !== undefined));
    const role = i === 0 ? 'เกมหลัก' : 'เกมสำรอง';
    return (
      <section
        key={g}
        aria-label={`${role} ${GAME_TH[g]}`}
        style={{ ...divider, display: 'flex', flexDirection: 'column', gap: 10 }}
      >
        <div>
          <h3 style={h3}>
            {role}: {GAME_TH[g]}
          </h3>
          <Msg slot={gameSlot(g)} />
        </div>
        {used.length ? (
          <div style={{ overflowX: 'auto' }}>
            <div
              role="group"
              aria-label={`ค่าความยาก ${GAME_TH[g]}`}
              style={{
                display: 'grid',
                gridTemplateColumns: '200px repeat(3, minmax(250px, 1fr))',
                columnGap: 16,
                rowGap: 4,
                alignItems: 'start',
              }}
            >
              <span style={muted}>ค่า</span>
              {MODES.map((m) => (
                <span key={m} style={{ ...muted, fontWeight: W.strong }}>
                  {MODE_TH[m]}
                </span>
              ))}
              {used.map((spec) => (
                <Row key={spec.key} spec={spec}>
                  {MODES.map((m) => (
                    <div key={m}>{paramCell(g, m, spec)}</div>
                  ))}
                </Row>
              ))}
            </div>
          </div>
        ) : null}
        {block ? thresholdsBlock(g) : null}
      </section>
    );
  }

  const fallbackOptions = [...detail.fallback_options];
  if (cfg.fallback_game && !fallbackOptions.includes(cfg.fallback_game)) fallbackOptions.unshift(cfg.fallback_game);
  const fallbackChanged = cfg.fallback_game !== live.config.fallback_game;

  return (
    <Card
      title="ร่าง"
      subtitle={`สร้างจากฉบับที่ ${baseNo} บันทึกล่าสุด ${whenText(stamp.at)}${stamp.by ? ` โดย ${stamp.by}` : ''}`}
    >
      {isStation ? (
        <Field
          label="เกมสำรอง"
          hint="ใช้เมื่อกล้องของผู้เล่นใช้ไม่ได้ หรือเมื่อเปิดสวิตช์ใช้เกมสำรองแทน"
          error={slotAt('fallback_game')?.text}
          reserveError
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Choice<GameId>
              label="เกมสำรอง"
              value={cfg.fallback_game ?? fallbackOptions[0]}
              disabled={busy}
              options={fallbackOptions.map((g) => ({ value: g, label: GAME_TH[g] }))}
              onChange={setFallback}
              style={{ width: 280 }}
            />
            {fallbackChanged ? (
              <Was text={`เดิม ${live.config.fallback_game ? GAME_TH[live.config.fallback_game] : 'ไม่มี'}`} />
            ) : null}
          </div>
        </Field>
      ) : null}

      {games.map(gameSection)}

      <div style={{ ...divider, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 280px) minmax(0, 1fr)', gap: 16 }}>
          <Field label="เวลามีผล" hint="เที่ยงคืนนี้ คือ 00:00 น. ตามเวลาไทย คะแนนรายวันของวันนี้ใช้ค่าเดียวกันทั้งวัน">
            <Choice<Effective>
              label="เวลามีผล"
              value={effective}
              disabled={busy}
              options={EFFECTIVE_OPTIONS}
              onChange={setEffective}
            />
          </Field>
          <Field label="หมายเหตุ (ถ้ามี)" hint="บอกเหตุผลที่เปลี่ยน คนอื่นเห็นในประวัติ">
            <input
              value={note}
              maxLength={NOTE_MAX}
              disabled={busy}
              onChange={(e) => setNote(e.target.value)}
              style={inputStyle}
            />
          </Field>
        </div>
        <Msg slot={formSlot} lines={2} />
        <div
          style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
        >
          <span style={{ ...muted, ...NUM }}>
            ต่างจากฉบับที่ใช้อยู่ {changes.length} ช่อง {dirty ? 'มีค่าที่ยังไม่ได้บันทึก' : 'บันทึกแล้ว'}
          </span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Button disabled={busy} onClick={() => setAskDiscard(true)}>
              ทิ้งร่าง
            </Button>
            <Button disabled={busy || !dirty} onClick={() => void save()}>
              บันทึกร่าง
            </Button>
            {stale ? (
              <Button
                variant="primary"
                busy={restarting}
                disabled={busy}
                onClick={() => setAskRestart(true)}
                style={{ minWidth: 240 }}
              >
                เริ่มร่างใหม่จากฉบับล่าสุด
              </Button>
            ) : (
              <Button
                variant="primary"
                disabled={busy || pending !== null}
                onClick={askPublish}
                style={{ minWidth: 240 }}
              >
                เผยแพร่ฉบับนี้
              </Button>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={askNow}
        title="เผยแพร่ทันที?"
        body={
          <>
            ค่าใหม่ของ {name} มีผลทันทีกับผู้เล่นที่
            {isStation ? (
              <>
                สแกนด่านหลังจากนี้ ผู้เล่นที่สแกนด่านไปแล้วยังเล่นด้วยค่าเดิม
                <Keep>จนเช็กอินหมดอายุ</Keep>
              </>
            ) : (
              'เริ่มเล่นหลังจากนี้ ผู้เล่นที่เริ่มเล่นไปแล้วยังเล่นด้วยค่าเดิมจนจบรอบนั้น'
            )}
          </>
        }
        confirmLabel="เผยแพร่ทันที"
        busy={busy}
        onConfirm={() => void publish('now')}
        onClose={() => !busy && setAskNow(false)}
      />
      <ConfirmDialog
        open={askDiscard}
        title="ทิ้งร่างนี้?"
        body={
          <>
            ค่าที่แก้ไว้ในร่างของ {name} ทั้งหมด ({changes.length} ช่องที่ต่างจากฉบับที่ใช้อยู่) จะหายและเอากลับมาไม่ได้ ฉบับที่ใช้อยู่ (ฉบับที่{' '}
            {live.version_no}) ไม่เปลี่ยน
          </>
        }
        confirmLabel="ทิ้งร่าง"
        danger
        busy={discardM.isPending}
        error={<Msg slot={discardM.error ? { kind: 'error', text: configErrorText(discardM.error) } : null} />}
        onConfirm={discard}
        onClose={() => {
          if (discardM.isPending) return;
          setAskDiscard(false);
          discardM.reset();
        }}
      />
      <ConfirmDialog
        open={askRestart}
        title={`เริ่มร่างใหม่จากฉบับที่ ${latestNo}?`}
        body={
          <>
            ค่าที่แก้ไว้ในร่างของ {name} ({lost.length} ช่องที่ต่างจากฉบับที่ {latestNo}) จะหายและเอากลับมาไม่ได้ ร่างใหม่จะคัดลอกค่าจากฉบับที่{' '}
            {latestNo} ให้แก้ต่อ
          </>
        }
        confirmLabel="ทิ้งร่างนี้แล้วเริ่มใหม่"
        danger
        busy={restarting}
        onConfirm={() => void restart()}
        onClose={() => !restarting && setAskRestart(false)}
      />
    </Card>
  );
}

function staleText(baseNo: number, latestNo: number): string {
  if (baseNo > latestNo)
    return `ฉบับที่ ${baseNo} ที่ร่างนี้คัดลอกมาถูกยกเลิกแล้ว ร่างนี้จึงเผยแพร่ไม่ได้ กดเริ่มร่างใหม่จากฉบับล่าสุด (ฉบับที่ ${latestNo}) แล้วแก้ค่าอีกครั้ง`;
  if (baseNo < latestNo)
    return `มีคนเผยแพร่ฉบับที่ ${latestNo} หลังจากร่างนี้สร้างจากฉบับที่ ${baseNo} ร่างนี้จึงเผยแพร่ไม่ได้ กดเริ่มร่างใหม่จากฉบับล่าสุดแล้วแก้ค่าอีกครั้ง`;
  return 'มีคนเผยแพร่ฉบับใหม่ไปก่อนแล้ว ร่างนี้สร้างจากฉบับเก่า เริ่มร่างใหม่จากฉบับล่าสุด';
}

function Row({ spec, children }: { spec: ParamSpec; children: ReactNode }) {
  const hint = spec.locked
    ? 'ผูกกับกติกาคะแนน แก้ไม่ได้'
    : spec.nullable
      ? `${rangeText(spec)} เว้นว่าง = ไม่มี`
      : rangeText(spec);
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', paddingTop: 8 }}>
        <span style={{ fontSize: T.sm, fontWeight: W.strong, color: C.label, lineHeight: 1.6 }}>{spec.label}</span>
        <span style={{ ...muted, ...NUM }}>{hint}</span>
      </div>
      {children}
    </>
  );
}

function valueAt(cfg: GameConfig, path: string): unknown {
  let cur: unknown = cfg;
  for (const part of path.split('.')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}
