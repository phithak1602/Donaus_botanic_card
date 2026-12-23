import { useState, type ReactNode } from 'react';
import {
  DEFAULT_SETTINGS,
  expectedRunGp,
  type AtkTable,
  type GpRate,
  type GpSources,
  type Mode,
  type Prices,
  type RedeemSettings,
} from '@bcq/shared';
import { C, MODE_TH, NUM } from '../_shared/ui';
import { Button, TableWrap, Th, cellKey, tdStyle } from '../_shared/kit';
import { fmt } from '../AdminFinance/format';
import { GP_SOURCES, isDivisor, stepText } from './changes';
import type { AlertNumbers } from './checks';
import { WarnSlot, Grid, Group, NumInput, NumberField } from './fields';
import { useChecks } from './form';

const STATIONS = 10;
const SPECIES = 25;
const MODES: Mode[] = ['easy', 'medium', 'hard'];
const MODE_DIVISORS = MODES.map((mode) => `play_divisor_${mode}`);
const REPLAY = `เล่นซ้ำได้ GP เต็ม วันละไม่เกิน ${DEFAULT_SETTINGS.replays_per_day} ครั้ง`;

export interface PointsValues {
  gp_rate: GpRate;
  redeem: RedeemSettings;
  gp_sources: GpSources;
  atk_table: AtkTable;
  admin: AlertNumbers;
  prices: Prices | undefined;
}

export interface PointsTabProps {
  value: PointsValues;
  onChange: (key: string, value: unknown) => void;
}

function backShare({ atk_table, gp_sources, gp_rate, prices }: PointsValues): string {
  const share = (mode: Mode) => {
    const play = {
      mode,
      step: 7,
      stations: STATIONS,
      explorerCards: 2,
      explorerStep: 7,
      quizCorrect: 7,
      signsScanned: 5,
      allTen: true,
      setBonus: false,
    };
    const baht = (expectedRunGp(play, { atk_table, gp_sources }) * gp_rate.baht) / gp_rate.gp;
    return Math.round((baht / (prices?.solo_adult ?? NaN)) * 100);
  };
  const low = share('easy');
  const high = share('hard');
  return Number.isFinite(low) && Number.isFinite(high)
    ? `ผู้เล่นทั่วไปได้ส่วนลดคืนราว ${low} ถึง ${high}% ของค่าเล่น`
    : 'ใส่ตัวเลขให้ครบเพื่อดูส่วนลดที่ผู้เล่นทั่วไปได้คืน';
}

export default function PointsTab({ value, onChange }: PointsTabProps) {
  const { gp_rate, redeem, admin } = value;
  const setRedeem = (patch: Partial<RedeemSettings>) => onChange('redeem', { ...redeem, ...patch });
  return (
    <>
      <Group first title="ใช้แต้มเป็นส่วนลด" note={backShare(value)}>
        <Grid columns={4}>
          <NumberField
            id="gp_rate.baht"
            label={`มูลค่า ${fmt(gp_rate.gp)} GP`}
            unit="บาท"
            value={gp_rate.baht}
            onChange={(baht) => onChange('gp_rate', { ...gp_rate, baht })}
          />
          <NumberField
            id="redeem.min_gp"
            label="แลกขั้นต่ำ"
            unit="GP"
            value={redeem.min_gp}
            onChange={(min_gp) => setRedeem({ min_gp })}
          />
          <NumberField
            id="redeem.step_gp"
            label="แลกทีละ"
            unit="GP"
            value={redeem.step_gp}
            onChange={(step_gp) => setRedeem({ step_gp })}
          />
          <NumberField
            id="redeem.max_bill_pct"
            label="ส่วนลดสูงสุดต่อบิล"
            unit="%"
            value={redeem.max_bill_pct}
            onChange={(max_bill_pct) => setRedeem({ max_bill_pct })}
          />
          <NumberField
            id="redeem.token_minutes"
            label="โค้ดหมดอายุ"
            unit="นาที"
            value={redeem.token_minutes}
            onChange={(token_minutes) => setRedeem({ token_minutes })}
          />
          <NumberField
            id="admin.gp_adjust_max"
            label="พนักงานปรับได้ครั้งละ"
            unit="GP"
            value={admin.gp_adjust_max}
            onChange={(gp_adjust_max) => onChange('admin', { ...admin, gp_adjust_max })}
          />
        </Grid>
      </Group>
      <Group title="ผู้เล่นได้ GP จากอะไร" note="คลิกตัวเลขเพื่อแก้">
        <Sources value={value.gp_sources} onChange={(next) => onChange('gp_sources', next)} />
      </Group>
      <Group title="พลังการ์ด (ATK)" note="ตามระดับความยากและขั้นที่ทำได้">
        <CardPower value={value.atk_table} onChange={(next) => onChange('atk_table', next)} />
      </Group>
    </>
  );
}

const flush = { width: 'calc(100% + 8px)', margin: '0 -8px 0 0', padding: '0 7px' } as const;
const tight = { ...tdStyle('right'), padding: '5px 12px' };
const tightKey = { ...cellKey(), padding: '5px 12px' };

interface SourcesProps {
  value: GpSources;
  onChange: (value: GpSources) => void;
}

function Sources({ value, onChange }: SourcesProps) {
  const { errorOf } = useChecks();
  const input = (key: string, label: string, before = '', after = '') => (
    <NumInput
      id={`gp_sources.${key}`}
      label={label}
      value={value[key]}
      before={before}
      after={after}
      className="settings-quiet"
      style={flush}
      onChange={(n) => onChange({ ...value, [key]: n })}
    />
  );
  const total = (n: number, after = '') => (Number.isFinite(n) ? `${fmt(n)}${after}` : '');
  const limit: Record<string, ReactNode> = {
    checkin: total(value.checkin * STATIONS, ' ต่อรอบ'),
    play_divisor_easy: REPLAY,
    play_divisor_medium: REPLAY,
    play_divisor_hard: REPLAY,
    play_divisor: REPLAY,
    explore_divisor: input('explore_cap', 'การ์ดสำรวจ ไม่เกิน', '', ' ต่อใบ'),
    quiz: total(value.quiz * STATIONS),
    scan: total(value.scan * SPECIES),
    complete_bonus: total(value.complete_bonus),
    set_bonus: total(value.set_bonus),
    perfect_bonus: total(value.perfect_bonus),
    duel_win: input('duel_daily_cap', 'ชนะการดวล ไม่เกิน', '', ' ต่อวัน'),
    review: '1 ครั้งต่อรอบ',
  };
  const perMode = MODE_DIVISORS.every((key) => key in value);
  const rows = GP_SOURCES.filter(([key]) => key in value && !(key === 'play_divisor' && perMode));
  const wrong = [...rows.map(([key]) => key), 'explore_cap', 'duel_daily_cap']
    .map((key) => errorOf(`gp_sources.${key}`))
    .find(Boolean);
  return (
    <>
      <TableWrap label="ผู้เล่นได้ GP จากอะไร" minWidth={520} maxHeight="none">
        <colgroup>
          <col style={{ width: '50%' }} />
          <col style={{ width: '25%' }} />
          <col style={{ width: '25%' }} />
        </colgroup>
        <thead>
          <tr>
            <Th>รายการ</Th>
            <Th align="right">ได้ GP</Th>
            <Th align="right">ไม่เกิน</Th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([key, label]) => (
            <tr key={key}>
              <td style={tightKey}>{label}</td>
              <td style={tight}>{input(key, `${label} ได้ GP`, isDivisor(key) ? 'ATK หาร ' : '')}</td>
              <td style={tight}>{limit[key]}</td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
      <WarnSlot msg={wrong} />
    </>
  );
}

interface CardPowerProps {
  value: AtkTable;
  onChange: (value: AtkTable) => void;
}

function CardPower({ value, onChange }: CardPowerProps) {
  const { errorOf } = useChecks();
  const [edit, setEdit] = useState(false);
  const wrong = MODES.flatMap((mode) => value[mode].map((_n, i) => errorOf(`atk_table.${mode}.${i}`))).find(Boolean);
  const change = (mode: Mode, at: number, n: number) =>
    onChange({ ...value, [mode]: value[mode].map((x, i) => (i === at ? n : x)) });
  return (
    <>
      <TableWrap label="พลังการ์ด" minWidth={680} maxHeight="none">
        <colgroup>
          <col style={{ width: '16%' }} />
          {value.steps.map((s) => (
            <col key={s} style={{ width: `${84 / value.steps.length}%` }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <Th>ระดับ</Th>
            {value.steps.map((s) => (
              <Th key={s} align="right">
                {stepText(s)}
              </Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {MODES.map((mode) => (
            <tr key={mode}>
              <td style={tightKey}>{MODE_TH[mode]}</td>
              {value[mode].map((n, i) => (
                <td key={i} style={tight}>
                  {edit ? (
                    <NumInput
                      id={`atk_table.${mode}.${i}`}
                      label={`พลังการ์ด ระดับ${MODE_TH[mode]} ${stepText(value.steps[i])}`}
                      value={n}
                      style={flush}
                      onChange={(next) => change(mode, i, next)}
                    />
                  ) : (
                    <span style={{ ...NUM, display: 'block', height: 44, lineHeight: '44px', color: C.label }}>
                      {Number.isFinite(n) ? fmt(n) : '–'}
                    </span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </TableWrap>
      <div style={{ marginBottom: 8 }}>
        <WarnSlot msg={wrong} />
      </div>
      <Button aria-pressed={edit} onClick={() => setEdit((on) => !on)} style={{ minWidth: 172 }}>
        {edit ? 'แก้เสร็จแล้ว' : 'แก้ตารางพลังการ์ด'}
      </Button>
    </>
  );
}
