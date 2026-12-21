import type { ReactNode } from 'react';
import { MODES, sameJson } from '@bcq/shared';
import type { GameConfig, GameId, Mode, ParamSpec, StepRule } from '@bcq/shared';
import Choice from '../_shared/Choice';
import Switch from '../_shared/Switch';
import { C, GAME_TH, MODE_TH, NUM, T, W } from '../_shared/ui';
import { TableWrap, Th, cellKey, inputStyle, tdStyle } from '../_shared/kit';
import { fmt } from '../AdminFinance/format';
import { fieldPath, stepRuleText, thresholdPath, valueText } from './format';

export type Slot = { kind: 'error' | 'info'; text: string } | null;

export interface MsgProps {
  slot: Slot;
  lines?: number;
}

export function Msg({ slot, lines = 1 }: MsgProps) {
  const bad = slot?.kind === 'error';
  return (
    <div
      role={bad ? 'alert' : undefined}
      style={{ minHeight: lines * 23, fontSize: T.sm, lineHeight: '23px', color: bad ? C.danger : C.muted, ...NUM }}
    >
      {slot?.text ?? ''}
    </div>
  );
}

const edge = (slot: Slot) => `1px solid ${slot?.kind === 'error' ? C.danger : C.field}`;
const cell = { ...tdStyle(), padding: '14px 12px 4px', verticalAlign: 'top' } as const;
const plain = { fontSize: T.md, color: C.label, lineHeight: '44px', ...NUM } as const;
const cellLabel = (spec: ParamSpec, mode: Mode, game: GameId) => `${spec.label} ${MODE_TH[mode]} ${GAME_TH[game]}`;

export interface ParamsTableProps {
  game: GameId;
  specs: ParamSpec[];
  cfg: GameConfig;
  live: GameConfig;
  busy: boolean;
  texts: Record<string, string>;
  slotAt: (path: string) => Slot;
  onNumber: (mode: Mode, spec: ParamSpec, text: string) => void;
  onChoice: (mode: Mode, spec: ParamSpec, value: string) => void;
  onBool: (mode: Mode, spec: ParamSpec, value: boolean) => void;
  onLeave: (path: string) => void;
}

export function ParamsTable({
  game,
  specs,
  cfg,
  live,
  busy,
  texts,
  slotAt,
  onNumber,
  onChoice,
  onBool,
  onLeave,
}: ParamsTableProps) {
  const block = cfg.difficulty[game];
  const was = live.difficulty[game];
  const used = specs.filter((s) => block && MODES.some((m) => block[m]?.[s.key] !== undefined));
  if (!used.length) return null;

  function control(mode: Mode, spec: ParamSpec, slot: Slot): ReactNode {
    const v = block?.[mode]?.[spec.key];
    const label = cellLabel(spec, mode, game);
    const path = fieldPath(game, mode, spec.key);
    if (v === undefined) return <span style={{ ...plain, color: C.muted }}>ไม่ใช้ในระดับนี้</span>;
    if (spec.locked) return <span style={plain}>{valueText({ ...spec, unit: undefined }, v)}</span>;
    if (spec.kind === 'bool' && typeof v === 'boolean')
      return (
        <span style={{ display: 'flex', alignItems: 'center', height: 44 }}>
          <Switch checked={v} label={label} disabled={busy} onChange={(on) => onBool(mode, spec, on)} />
        </span>
      );
    if (spec.kind === 'number' && (typeof v === 'number' || v === null))
      return (
        <input
          aria-label={label}
          aria-invalid={slot?.kind === 'error' || undefined}
          inputMode="decimal"
          value={texts[path] ?? (v === null || Number.isNaN(v) ? '' : String(v))}
          disabled={busy}
          onChange={(e) => onNumber(mode, spec, e.target.value)}
          onBlur={() => onLeave(path)}
          style={{ ...inputStyle, ...NUM, width: 128, border: edge(slot) }}
        />
      );
    const options =
      spec.kind === 'choice'
        ? spec.options.map((o) => ({ ...o }))
        : [
            { value: 'true', label: 'มี' },
            { value: 'false', label: 'ไม่มี' },
          ];
    const current = String(v);
    if (!options.some((o) => o.value === current)) options.push({ value: current, label: `${current} (ค่าเดิม)` });
    return (
      <Choice<string>
        label={label}
        value={current}
        disabled={busy}
        options={options}
        style={{ width: 128 }}
        onChange={(x) => (spec.kind === 'bool' ? onBool(mode, spec, x === 'true') : onChoice(mode, spec, x))}
      />
    );
  }

  return (
    <TableWrap label={`ค่าของเกม${GAME_TH[game]}`} minWidth={720} maxHeight="none">
      <colgroup>
        {['34%', '22%', '22%', '22%'].map((w, i) => (
          <col key={i} style={{ width: w }} />
        ))}
      </colgroup>
      <thead>
        <tr>
          <Th>ค่าของเกม{GAME_TH[game]}</Th>
          {MODES.map((m) => (
            <Th key={m}>{MODE_TH[m]}</Th>
          ))}
        </tr>
      </thead>
      <tbody>
        {used.map((spec) => {
          const note = spec.locked ? 'ผูกกับกติกาคะแนน แก้ไม่ได้' : spec.nullable ? 'เว้นว่างได้เมื่อไม่ใช้' : '';
          return (
            <tr key={spec.key}>
              <td style={{ ...cell, ...(note ? { paddingTop: 13 } : { paddingTop: 23 }) }}>
                <div style={{ fontWeight: W.strong, color: C.ink }}>
                  {spec.label}
                  {spec.unit ? ` (${spec.unit})` : ''}
                </div>
                {note ? <div style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>{note}</div> : null}
              </td>
              {MODES.map((mode) => {
                const own = slotAt(fieldPath(game, mode, spec.key));
                const before = was?.[mode]?.[spec.key];
                const changed = was !== undefined && !sameJson(block?.[mode]?.[spec.key], before);
                const slot =
                  own ?? (changed ? { kind: 'info' as const, text: `เดิม ${valueText(spec, before)}` } : null);
                return (
                  <td key={mode} style={cell}>
                    {control(mode, spec, own)}
                    <Msg slot={slot} />
                  </td>
                );
              })}
            </tr>
          );
        })}
      </tbody>
    </TableWrap>
  );
}

export interface StepsTableProps {
  game: GameId;
  rule: StepRule | undefined;
  tester: boolean;
  busy: boolean;
  texts: Record<string, string>;
  slotAt: (path: string) => Slot;
  onScore: (mode: Mode, step: number, text: string) => void;
  onLeave: (path: string) => void;
}

const STEPS = Array.from({ length: 10 }, (_, i) => i);

export function StepsTable({ game, rule, tester, busy, texts, slotAt, onScore, onLeave }: StepsTableProps) {
  if (rule?.type !== 'thresholds')
    return <div style={{ fontSize: T.md, color: C.label, lineHeight: 1.6 }}>{stepRuleText(rule, game)}</div>;
  const bad = MODES.map((m) => ({ m, slot: slotAt(thresholdPath(game, m)) })).find((x) => x.slot);
  return (
    <div>
      <TableWrap label={`คะแนนแต่ละขั้นของเกม${GAME_TH[game]}`} minWidth={tester ? 920 : 760} maxHeight="none">
        <colgroup>
          <col style={{ width: '14%' }} />
          {STEPS.map((i) => (
            <col key={i} style={{ width: '8.6%' }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <Th>ระดับ</Th>
            {STEPS.map((i) => (
              <Th key={i} align="right">
                ขั้น {i + 1}
              </Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {MODES.map((mode) => {
            const path = thresholdPath(game, mode);
            const slot = slotAt(path);
            const list = rule.thresholds[mode] ?? [];
            return (
              <tr key={mode}>
                <td style={cellKey()}>{MODE_TH[mode]}</td>
                {STEPS.map((i) => {
                  const n = list[i];
                  const key = `${path}.${i}`;
                  if (!tester)
                    return (
                      <td key={i} style={tdStyle('right')}>
                        {Number.isFinite(n) ? fmt(n) : 'ไม่มี'}
                      </td>
                    );
                  return (
                    <td key={i} style={{ ...tdStyle('right'), paddingLeft: 4, paddingRight: 4 }}>
                      <input
                        aria-label={`คะแนนขั้น ${i + 1} ${MODE_TH[mode]} ${GAME_TH[game]}`}
                        aria-invalid={slot?.kind === 'error' || undefined}
                        inputMode="decimal"
                        disabled={busy}
                        value={texts[key] ?? (Number.isFinite(n) ? String(n) : '')}
                        onChange={(e) => onScore(mode, i, e.target.value)}
                        onBlur={() => onLeave(path)}
                        style={{
                          ...inputStyle,
                          ...NUM,
                          width: 68,
                          padding: '0 8px',
                          textAlign: 'right',
                          border: edge(slot),
                        }}
                      />
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </TableWrap>
      {tester || bad ? (
        <Msg slot={bad?.slot ? { kind: bad.slot.kind, text: `${MODE_TH[bad.m]}: ${bad.slot.text}` } : null} />
      ) : null}
    </div>
  );
}
