// Inputs and looks shared by the AdminSettings sections (design: handoff/design/screens/AdminSettings.dc.html).
import { useState, type CSSProperties, type ReactNode } from 'react';
import { C, NUM, T, W } from '../_shared/ui';
import { inputStyle } from '../_shared/kit';
import { fmt } from '../AdminFinance/format';

export const note: CSSProperties = { fontSize: T.xs, color: C.muted, lineHeight: 1.6 };
export const h3: CSSProperties = { margin: 0, fontWeight: W.strong, fontSize: T.md, lineHeight: 1.6, color: C.ink };
export const numBox: CSSProperties = { ...inputStyle, ...NUM, textAlign: 'right' };
export const cellBox: CSSProperties = { ...inputStyle, ...NUM, width: 90, height: 36, padding: '0 8px' };
export const check: CSSProperties = { width: 20, height: 20, margin: 0, flexShrink: 0, accentColor: C.green };
export const checkRow: CSSProperties = {
  display: 'flex',
  gap: 8,
  alignItems: 'center',
  fontSize: T.sm,
  lineHeight: 1.6,
  color: C.ink,
};
export const formGrid = (min: number): CSSProperties => ({
  display: 'grid',
  gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`,
  gap: '12px 16px',
  alignItems: 'end',
});

export function NumField({
  value,
  onChange,
  label,
  style,
  nullable,
  prefix = '',
  nullText = '∞',
}: {
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  label: string;
  style?: CSSProperties;
  nullable?: boolean;
  prefix?: string;
  nullText?: string;
}) {
  const shown = (v: number | null | undefined) =>
    v == null ? (nullable ? nullText : '') : Number.isFinite(v) ? prefix + fmt(v) : '';
  const [text, setText] = useState(() => shown(value));
  const [seen, setSeen] = useState(value);
  const [touched, setTouched] = useState(false);
  if (!Object.is(seen, value)) {
    setSeen(value);
    if (!Object.is(parse(text), value)) setText(shown(value));
  }
  function parse(t: string): number | null {
    const s = t.replace(prefix, '').replace(/[,\s]/g, '');
    if (nullable && (s === '' || s === '∞' || s === nullText)) return null;
    return s === '' ? NaN : Number(s);
  }
  const bad = touched && !nullable && !Number.isFinite(parse(text) as number);
  return (
    <input
      inputMode="decimal"
      aria-label={label}
      aria-invalid={bad || undefined}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = parse(e.target.value);
        setSeen(n as number);
        onChange(n);
      }}
      onBlur={() => {
        setTouched(true);
        const n = parse(text);
        if (n === null || Number.isFinite(n)) setText(shown(n));
      }}
      style={{ ...cellBox, ...style, ...(bad ? { borderColor: C.danger } : null) }}
    />
  );
}

export function WarnSlot({ msg, lines = 1, style }: { msg: ReactNode; lines?: number; style?: CSSProperties }) {
  return (
    <div
      role={msg ? 'alert' : undefined}
      style={{
        minHeight: lines * 21,
        fontSize: T.xs,
        fontWeight: W.strong,
        color: C.danger,
        lineHeight: 1.6,
        ...style,
      }}
    >
      {msg}
    </div>
  );
}
