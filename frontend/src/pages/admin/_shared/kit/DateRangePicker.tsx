import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '../icons';
import { C, LAYER_SHADOW, NUM, RADIUS, T, W, addDays, field, thaiDate } from '../ui';
import { Button } from './Button';
import {
  MAX_DAYS,
  dayCount,
  isRange,
  monthGrid,
  monthTitle,
  parseThaiDate,
  presetRange,
  rangeText,
  shiftMonth,
  type DatePreset,
  type DateRange,
} from './dates';
import { useLayer } from './useLayer';

const PRESETS: { key: DatePreset; label: string }[] = [
  { key: 'today', label: 'วันนี้' },
  { key: 'yesterday', label: 'เมื่อวาน' },
  { key: 'last7', label: '7 วันล่าสุด' },
  { key: 'last30', label: '30 วันล่าสุด' },
  { key: 'month', label: 'เดือนนี้' },
  { key: 'lastMonth', label: 'เดือนที่แล้ว' },
  { key: 'season', label: 'ตลอดฤดูกาล' },
];
const WEEK = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const NAME = 'เลือกช่วงวันที่';

export interface DateRangePickerProps {
  value: DateRange;
  onChange: (range: DateRange) => void;
  today: string;
  seasonStart?: string | null;
  marked?: ReadonlySet<string>;
}

export function DateRangePicker({ value, onChange, today, seasonStart, marked }: DateRangePickerProps) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { opener, layer, host, placed, style, refocus } = useLayer({ open, onClose: close, align: 'start', gap: 8 });
  const text = rangeText(value);
  const leave = () => {
    refocus();
    close();
  };

  useEffect(() => {
    if (open && placed)
      layer.current?.querySelector<HTMLElement>('.admin-day[tabindex="0"]')?.focus({ preventScroll: true });
  }, [open, placed, layer]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      leave();
    } else if (e.key === 'Tab') {
      const stops = [
        ...(layer.current?.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"]), input') ?? []),
      ];
      const at = stops.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      stops[(at + (e.shiftKey ? stops.length - 1 : 1)) % stops.length]?.focus();
    }
  };

  return (
    <>
      <button
        ref={opener}
        type="button"
        data-tour="dates"
        aria-label={`${NAME} ${text}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 12,
          flex: 'none',
          maxWidth: '100%',
          minWidth: 256,
          height: 44,
          padding: '0 16px',
          boxSizing: 'border-box',
          border: `1px solid ${open ? C.green : C.field}`,
          boxShadow: open ? `inset 0 0 0 1px ${C.green}` : 'none',
          borderRadius: RADIUS.md,
          background: C.white,
          color: C.ink,
          fontSize: T.md,
          lineHeight: 1.6,
          whiteSpace: 'nowrap',
          cursor: 'pointer',
        }}
      >
        <span style={{ color: C.green, display: 'flex' }}>
          <Icon name="calendar" />
        </span>
        <span style={{ ...NUM, flex: 1, textAlign: 'left' }}>{text}</span>
        <Icon name="chevronDown" size={18} />
      </button>
      {open
        ? createPortal(
            <div
              ref={layer}
              role="dialog"
              aria-label={NAME}
              className="admin-layer"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={onKey}
              style={{
                ...style,
                width: 'min(540px, calc(100vw - 16px))',
                borderRadius: RADIUS.lg,
                boxShadow: LAYER_SHADOW,
              }}
            >
              <Body
                value={value}
                today={today}
                seasonStart={seasonStart}
                marked={marked}
                onCancel={leave}
                onDone={(range) => {
                  leave();
                  onChange(range);
                }}
              />
            </div>,
            host(),
          )
        : null}
    </>
  );
}

interface BodyProps {
  value: DateRange;
  today: string;
  seasonStart?: string | null;
  marked?: ReadonlySet<string>;
  onCancel: () => void;
  onDone: (range: DateRange) => void;
}

function Body({ value, today, seasonStart, marked, onCancel, onDone }: BodyProps) {
  const [draft, setDraft] = useState(value);
  const [half, setHalf] = useState(false);
  const [month, setMonth] = useState(value.to.slice(0, 7));
  const [cursor, setCursor] = useState(value.to);
  const [typed, setTyped] = useState<{ from: string | null; to: string | null }>({ from: null, to: null });
  const [error, setError] = useState('');
  const grid = useRef<HTMLTableElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
  }, [cursor, month]);

  const set = (range: DateRange) => {
    setDraft(range);
    setTyped({ from: null, to: null });
    setError('');
  };

  const pick = (day: string) => {
    setCursor(day);
    if (!half) {
      set({ from: day, to: day });
      setHalf(true);
    } else {
      set(day < draft.from ? { from: day, to: draft.from } : { from: draft.from, to: day });
      setHalf(false);
    }
  };

  const read = (): DateRange | null => {
    const from = typed.from === null ? draft.from : parseThaiDate(typed.from);
    const to = typed.to === null ? draft.to : parseThaiDate(typed.to);
    if (!from || !to) {
      setError('พิมพ์วันที่แบบ 21/12/2569');
      return null;
    }
    const range = from <= to ? { from, to } : { from: to, to: from };
    if (range.to > today) {
      setError('เลือกได้ถึงวันนี้');
      return null;
    }
    if (dayCount(range) > MAX_DAYS || !isRange(range, today)) {
      setError(`เลือกได้ไม่เกิน ${MAX_DAYS} วัน`);
      return null;
    }
    return range;
  };

  const leaveField = () => {
    if (typed.from === null && typed.to === null) return;
    const range = read();
    if (!range) return;
    set(range);
    setHalf(false);
    setMonth(range.to.slice(0, 7));
    setCursor(range.to);
  };

  const done = () => {
    const range = read();
    if (range) onDone(range);
  };

  const step = (e: KeyboardEvent<HTMLButtonElement>) => {
    const by: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (!by[e.key]) return;
    e.preventDefault();
    const day = addDays(cursor, by[e.key]);
    if (day > today) return;
    moved.current = true;
    setCursor(day);
    setMonth(day.slice(0, 7));
  };

  const inMonth = cursor.startsWith(month);
  const lastMonth = month >= today.slice(0, 7);
  const turn = (by: number) => {
    const next = shiftMonth(month, by);
    setMonth(next);
    setCursor(`${next}-01`);
  };

  return (
    <div className="admin-dates">
      <div role="group" aria-label="ช่วงที่ใช้บ่อย" className="admin-dates-presets">
        {PRESETS.filter((p) => p.key !== 'season' || seasonStart).map((p) => {
          const range = presetRange(p.key, today, seasonStart);
          const on = range.from === draft.from && range.to === draft.to;
          return (
            <button
              key={p.key}
              type="button"
              className="admin-preset"
              aria-pressed={on}
              onClick={() => {
                set(range);
                setHalf(false);
                setMonth(range.to.slice(0, 7));
                setCursor(range.to);
              }}
              style={{
                height: 44,
                padding: '0 14px',
                border: 0,
                borderRadius: 10,
                background: on ? C.softBg : 'transparent',
                color: on ? C.softFg : C.label,
                fontSize: 'inherit',
                lineHeight: 1.6,
                textAlign: 'left',
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <div style={{ flex: '1 1 300px', minWidth: 0, padding: '20px 24px', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', gap: 12 }}>
          {(['from', 'to'] as const).map((side) => (
            <DayField
              key={side}
              label={side === 'from' ? 'ตั้งแต่' : 'ถึง'}
              value={typed[side] ?? thaiDate(draft[side])}
              wrong={Boolean(error)}
              onType={(v) => setTyped((t) => ({ ...t, [side]: v }))}
              onLeave={leaveField}
              onEnter={done}
            />
          ))}
        </div>
        <div
          role={error ? 'alert' : undefined}
          style={{ minHeight: 23, fontSize: T.sm, lineHeight: 1.6, color: C.danger, fontWeight: W.strong }}
        >
          {error}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', height: 44 }}>
          <Turn name="chevronLeft" label="เดือนก่อนหน้า" onClick={() => turn(-1)} />
          <div
            aria-live="polite"
            style={{ ...NUM, flex: 1, textAlign: 'center', fontWeight: W.strong, color: C.ink, lineHeight: 1.6 }}
          >
            {monthTitle(month)}
          </div>
          <Turn name="chevronRight" label="เดือนถัดไป" disabled={lastMonth} onClick={() => turn(1)} />
        </div>
        <table
          ref={grid}
          aria-label={monthTitle(month)}
          style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}
        >
          <thead>
            <tr>
              {WEEK.map((d) => (
                <th
                  key={d}
                  scope="col"
                  style={{ height: 32, padding: 0, fontSize: T.sm, fontWeight: W.regular, color: C.muted }}
                >
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {monthGrid(month).map((week, i) => (
              <tr key={i}>
                {week.map((day, k) => (
                  <td key={k} style={{ height: 44, padding: '2px 0' }}>
                    {day ? (
                      <Day
                        day={day}
                        draft={draft}
                        off={day > today}
                        played={Boolean(marked?.has(day))}
                        stop={inMonth ? day === cursor : day.endsWith('-01')}
                        onPick={() => pick(day)}
                        onKeyDown={step}
                      />
                    ) : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 8,
            marginTop: 12,
            paddingTop: 16,
            borderTop: `1px solid ${C.line}`,
          }}
        >
          <span style={{ flex: '1 1 96px', fontSize: T.sm, color: C.muted, whiteSpace: 'nowrap' }}>
            {marked ? (
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span
                  aria-hidden="true"
                  style={{ width: 6, height: 6, borderRadius: RADIUS.pill, background: C.green }}
                />
                วันที่มีคนเล่น
              </span>
            ) : null}
          </span>
          <Button onClick={onCancel}>ยกเลิก</Button>
          <Button variant="primary" onClick={done}>
            ดูช่วงนี้
          </Button>
        </div>
      </div>
    </div>
  );
}

interface DayFieldProps {
  label: ReactNode;
  value: string;
  wrong: boolean;
  onType: (value: string) => void;
  onLeave: () => void;
  onEnter: () => void;
}

function DayField({ label, value, wrong, onType, onLeave, onEnter }: DayFieldProps) {
  const id = useId();
  return (
    <div style={{ flex: '1 1 120px', minWidth: 0 }}>
      <label htmlFor={id} style={{ fontSize: T.sm, lineHeight: 1.6, color: C.label }}>
        {label}
      </label>
      <input
        id={id}
        value={value}
        autoComplete="off"
        aria-invalid={wrong || undefined}
        onChange={(e) => onType(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={onLeave}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onEnter();
        }}
        style={{ ...field, ...NUM, marginTop: 4 }}
      />
    </div>
  );
}

function Turn({
  name,
  label,
  disabled,
  onClick,
}: {
  name: IconName;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="admin-page"
      style={roundStyle(disabled)}
    >
      <Icon name={name} />
    </button>
  );
}

const roundStyle = (disabled?: boolean): CSSProperties => ({
  width: 44,
  height: 44,
  padding: 0,
  border: 0,
  borderRadius: RADIUS.md,
  background: 'transparent',
  color: disabled ? C.disabled : C.label,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: disabled ? 'default' : 'pointer',
});

interface DayProps {
  day: string;
  draft: DateRange;
  off: boolean;
  played: boolean;
  stop: boolean;
  onPick: () => void;
  onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => void;
}

function Day({ day, draft, off, played, stop, onPick, onKeyDown }: DayProps) {
  const first = day === draft.from;
  const last = day === draft.to;
  const end = first || last;
  const within = day >= draft.from && day <= draft.to;
  return (
    <button
      type="button"
      className="admin-day"
      disabled={off}
      tabIndex={stop ? 0 : -1}
      data-end={end || undefined}
      aria-pressed={within}
      aria-label={`${thaiDate(day)}${played ? ' มีคนเล่น' : ''}`}
      onClick={onPick}
      onKeyDown={onKeyDown}
      style={{
        ...NUM,
        position: 'relative',
        display: 'block',
        width: '100%',
        height: 44,
        padding: 0,
        border: 0,
        borderRadius: `${first || !within ? 12 : 0}px ${last || !within ? 12 : 0}px ${last || !within ? 12 : 0}px ${first || !within ? 12 : 0}px`,
        background: end ? C.green : within ? C.softBg : 'transparent',
        color: end ? C.white : off ? C.disabled : C.ink,
        fontSize: 'inherit',
        lineHeight: 1.6,
        cursor: off ? 'default' : 'pointer',
      }}
    >
      {Number(day.slice(8))}
      {played ? (
        <span
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 5,
            width: 5,
            height: 5,
            marginLeft: -2.5,
            borderRadius: RADIUS.pill,
            background: end ? C.white : C.green,
          }}
        />
      ) : null}
    </button>
  );
}
