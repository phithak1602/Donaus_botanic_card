import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { zonedDate } from '@bcq/shared';
import { Icon, type IconName } from '../_shared/icons';
import { C, LAYER_SHADOW, NUM, RADIUS, T, W, addDays, field, thaiDate } from '../_shared/ui';
import { labelTextStyle } from '../_shared/kit';
import { monthGrid, monthTitle, shiftMonth } from '../_shared/kit/dates';
import { useLayer } from '../_shared/kit/useLayer';

const WEEK = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

export interface DayFieldProps {
  label: string;
  value: string;
  min?: string;
  disabled?: boolean;
  onChange: (day: string) => void;
}

export default function DayField({ label, value, min, disabled = false, onChange }: DayFieldProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { opener, layer, host, placed, style, refocus } = useLayer({ open, onClose: close, align: 'start', gap: 8 });
  const leave = () => {
    refocus();
    close();
  };

  useEffect(() => {
    if (open && placed) layer.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
  }, [open, placed, layer]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
      <span id={`${id}-label`} style={labelTextStyle}>
        {label}
      </span>
      <button
        ref={opener}
        id={id}
        type="button"
        aria-labelledby={`${id}-label ${id}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        style={{
          ...field,
          ...NUM,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          lineHeight: 1.6,
          textAlign: 'left',
          whiteSpace: 'nowrap',
          color: value ? C.ink : C.muted,
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.5 : 1,
        }}
      >
        {value ? thaiDate(value) : 'เลือกวัน'}
        <span style={{ color: C.green, display: 'flex' }}>
          <Icon name="calendar" />
        </span>
      </button>
      {open
        ? createPortal(
            <div
              ref={layer}
              role="dialog"
              aria-label={label}
              className="admin-layer"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.key !== 'Escape') return;
                e.preventDefault();
                e.stopPropagation();
                leave();
              }}
              style={{
                ...style,
                width: 'min(320px, calc(100vw - 16px))',
                padding: '12px 16px 16px',
                boxSizing: 'border-box',
                borderRadius: RADIUS.lg,
                boxShadow: LAYER_SHADOW,
              }}
            >
              <Month
                value={value}
                min={min}
                onPick={(day) => {
                  leave();
                  onChange(day);
                }}
              />
            </div>,
            host(),
          )
        : null}
    </div>
  );
}

function Month({ value, min = '', onPick }: { value: string; min?: string; onPick: (day: string) => void }) {
  const today = zonedDate(new Date());
  const [cursor, setCursor] = useState(value || (min > today ? min : today));
  const month = cursor.slice(0, 7);
  const grid = useRef<HTMLTableElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus({ preventScroll: true });
  }, [cursor]);

  const step = (e: KeyboardEvent) => {
    const by: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (!by[e.key]) return;
    e.preventDefault();
    moved.current = true;
    setCursor(addDays(cursor, by[e.key]));
  };

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', height: 44 }}>
        <Turn name="chevronLeft" label="เดือนก่อนหน้า" onClick={() => setCursor(`${shiftMonth(month, -1)}-01`)} />
        <div
          aria-live="polite"
          style={{ ...NUM, flex: 1, textAlign: 'center', fontWeight: W.strong, color: C.ink, lineHeight: 1.6 }}
        >
          {monthTitle(month)}
        </div>
        <Turn name="chevronRight" label="เดือนถัดไป" onClick={() => setCursor(`${shiftMonth(month, 1)}-01`)} />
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
                <td key={k} style={{ height: 44, padding: 0 }}>
                  {day ? (
                    <button
                      type="button"
                      className="admin-day"
                      disabled={day < min}
                      tabIndex={day === cursor ? 0 : -1}
                      data-end={day === value || undefined}
                      aria-pressed={day === value}
                      aria-label={thaiDate(day)}
                      onClick={() => onPick(day)}
                      onKeyDown={step}
                      style={{
                        ...NUM,
                        display: 'block',
                        width: '100%',
                        height: 44,
                        padding: 0,
                        border: 0,
                        borderRadius: RADIUS.md,
                        background: day === value ? C.green : 'transparent',
                        color: day === value ? C.white : day < min ? C.disabled : C.ink,
                        fontSize: 'inherit',
                        lineHeight: 1.6,
                        cursor: day < min ? 'default' : 'pointer',
                      }}
                    >
                      {Number(day.slice(8))}
                    </button>
                  ) : null}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Turn({ name, label, onClick }: { name: IconName; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="admin-page"
      style={{
        width: 44,
        height: 44,
        padding: 0,
        border: 0,
        borderRadius: RADIUS.md,
        background: 'transparent',
        color: C.label,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
      }}
    >
      <Icon name={name} />
    </button>
  );
}
