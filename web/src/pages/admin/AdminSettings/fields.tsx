// Inputs and looks shared by the AdminSettings sections (design: handoff/design/screens/AdminSettings.dc.html).
import { useState, type CSSProperties, type ReactNode } from 'react';
import { C, HEAD, SANS } from '../_shared/ui';

export const panel: CSSProperties = { background: C.card, borderRadius: 16, padding: '18px 20px', boxSizing: 'border-box' };
export const h2: CSSProperties = { margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 18, lineHeight: '30px' };
export const rowLabel: CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, fontSize: 14.5 };
export const note: CSSProperties = { fontSize: 13, color: C.muted, lineHeight: 1.5 };
export const th: CSSProperties = { fontWeight: 500, padding: '8px 6px', textAlign: 'left', lineHeight: '20px' };
export const theadRow: CSSProperties = { color: C.muted, fontSize: 13, borderBottom: `1px solid ${C.line}` };
export const bodyRow: CSSProperties = { borderBottom: `1px solid ${C.rowLine}` };
/** "+ เพิ่มของ" / "+ เพิ่มรางวัล" */
export const addBtn: CSSProperties = {
  height: 40,
  padding: '0 14px',
  borderRadius: 10,
  border: `1px solid ${C.green}`,
  background: '#FFFFFF',
  color: C.green,
  fontFamily: HEAD,
  fontWeight: 600,
  fontSize: 14,
};
/** underlined green text button ("ดูทุกเกม", "แก้ไขตาราง") */
export const linkBtn: CSSProperties = {
  padding: 0,
  border: 0,
  background: 'none',
  color: C.green,
  textDecoration: 'underline',
  cursor: 'pointer',
  fontFamily: HEAD,
  fontWeight: 600,
  fontSize: 14,
};
export const select: CSSProperties = {
  width: 150,
  height: 40,
  borderRadius: 10,
  border: `1.5px solid ${C.field}`,
  padding: '0 10px',
  fontSize: 14.5,
  fontFamily: SANS,
  color: C.ink,
  background: '#FFFFFF',
};
/** big right-aligned number box of the top cards (112 × 42 with its border) */
export const bigBox: CSSProperties = {
  width: 112,
  height: 42,
  borderRadius: 8,
  border: `1px solid ${C.field}`,
  padding: '0 10px',
  fontSize: 15,
  textAlign: 'right',
  boxSizing: 'border-box',
  fontFamily: SANS,
  color: C.ink,
};
/** number box inside the tables (90 × 36) */
export const cellBox: CSSProperties = {
  width: 90,
  height: 36,
  borderRadius: 8,
  border: `1px solid ${C.field}`,
  padding: '0 8px',
  fontSize: 14,
  boxSizing: 'border-box',
  fontFamily: SANS,
  color: C.ink,
};
export const check: CSSProperties = { width: 20, height: 20, accentColor: C.green };

const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

/**
 * Number box that keeps what is typed and reports a number (NaN while it cannot be read, which blocks publishing).
 * `nullable`: empty or "∞" = null (unlimited). `prefix`: shown before the number ("÷").
 */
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
  const shown = (v: number | null | undefined) => (v == null ? (nullable ? nullText : '') : Number.isFinite(v) ? prefix + fmt(v) : '');
  const [text, setText] = useState(() => shown(value));
  const [seen, setSeen] = useState(value);
  if (!Object.is(seen, value)) {
    // changed from outside (published, reset): show the new value unless it is what was typed
    setSeen(value);
    if (!Object.is(parse(text), value)) setText(shown(value));
  }
  function parse(t: string): number | null {
    const s = t.replace(prefix, '').replace(/[,\s]/g, '');
    if (nullable && (s === '' || s === '∞' || s === nullText)) return null;
    return s === '' ? NaN : Number(s);
  }
  const bad = !nullable && !Number.isFinite(parse(text) as number);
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
        const n = parse(text);
        if (n === null || Number.isFinite(n)) setText(shown(n));
      }}
      style={{ ...cellBox, ...style, ...(bad ? { borderColor: C.danger, borderWidth: 1.5 } : null) }}
    />
  );
}

export function Section({ title, right, children, style, labelId }: { title: string; right?: ReactNode; children: ReactNode; style?: CSSProperties; labelId: string }) {
  return (
    <section aria-labelledby={labelId} style={{ ...panel, ...style }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <h2 id={labelId} style={h2}>
          {title}
        </h2>
        {right}
      </div>
      {children}
    </section>
  );
}
