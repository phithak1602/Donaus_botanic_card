import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { C, NUM, T, W } from '../_shared/ui';
import { Field, inputStyle, labelTextStyle } from '../_shared/kit';
import { h2Style } from '../_shared/kit/Panel';
import { fmt } from '../AdminFinance/format';
import { useChecks } from './form';

export interface GroupProps {
  title: ReactNode;
  note?: ReactNode;
  first?: boolean;
  children: ReactNode;
}

export function Group({ title, note, first = false, children }: GroupProps) {
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '16px 48px',
        padding: first ? '0 0 32px' : '32px 0',
        borderTop: first ? undefined : `1px solid ${C.line}`,
      }}
    >
      <div style={{ flex: '1 1 260px', maxWidth: 320 }}>
        <h2 style={h2Style}>{title}</h2>
        {note ? <div style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>{note}</div> : null}
      </div>
      <div style={{ flex: '999 1 520px', minWidth: 0, maxWidth: '100%' }}>{children}</div>
    </div>
  );
}

export interface GridProps {
  columns: number;
  narrowest?: number;
  children: ReactNode;
}

export function Grid({ columns, narrowest = 130, children }: GridProps) {
  const share = `calc((100% - ${16 * (columns - 1)}px) / ${columns})`;
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: `repeat(auto-fill, minmax(max(${narrowest}px, ${share}), 1fr))`,
        gap: '4px 16px',
      }}
    >
      {children}
    </div>
  );
}

export interface NumInputProps {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
  before?: string;
  after?: string;
  className?: string;
  style?: CSSProperties;
}

const parse = (typed: string): number => {
  const plain = typed.replace(/[,\s]/g, '');
  return plain === '' ? NaN : Number(plain);
};

export function NumInput({ id, label, value, onChange, before = '', after = '', className, style }: NumInputProps) {
  const { errorOf, leave } = useChecks();
  const [typed, setTyped] = useState('');
  const [inside, setInside] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const good = Number.isFinite(value);
  const wrong = !!errorOf(id);
  useLayoutEffect(() => {
    if (inside) input.current?.select();
  }, [inside]);
  return (
    <input
      ref={input}
      inputMode="decimal"
      autoComplete="off"
      maxLength={24}
      aria-label={label}
      aria-invalid={wrong || undefined}
      className={className}
      value={inside || !good ? typed : `${before}${fmt(value)}${after}`}
      onFocus={() => {
        setInside(true);
        if (good) setTyped(fmt(value));
      }}
      onChange={(e) => {
        setTyped(e.target.value);
        onChange(parse(e.target.value));
      }}
      onBlur={() => {
        setInside(false);
        leave(id);
      }}
      style={{
        ...inputStyle,
        ...NUM,
        textAlign: 'right',
        minWidth: 0,
        ...style,
        ...(wrong ? { borderColor: C.danger } : null),
      }}
    />
  );
}

export interface NumberFieldProps extends Pick<NumInputProps, 'id' | 'label' | 'value' | 'onChange'> {
  unit: string;
}

export function NumberField({ id, label, value, onChange, unit }: NumberFieldProps) {
  const { errorOf } = useChecks();
  return (
    <Field label={label} error={errorOf(id)} reserveError>
      <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <NumInput id={id} label={label} value={value} onChange={onChange} />
        <span style={{ whiteSpace: 'nowrap', color: C.label, lineHeight: 1.6 }}>{unit}</span>
      </span>
    </Field>
  );
}

export interface TextFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  rows?: number;
  hint?: string;
  lang?: string;
  numeric?: boolean;
}

export function TextField({ id, label, value, onChange, maxLength, rows, hint, lang, numeric }: TextFieldProps) {
  const { errorOf, leave } = useChecks();
  const error = errorOf(id);
  const line = error ? { borderColor: C.danger } : null;
  const shared = {
    value,
    maxLength,
    lang,
    'aria-label': label,
    'aria-invalid': error ? true : undefined,
    onBlur: () => leave(id),
  };
  return (
    <Field label={label} error={error} reserveError>
      {rows ? (
        <textarea
          {...shared}
          rows={rows}
          onChange={(e) => onChange(e.target.value)}
          style={{
            ...inputStyle,
            height: 'auto',
            padding: '10px 14px',
            resize: 'vertical',
            display: 'block',
            ...line,
          }}
        />
      ) : (
        <input
          {...shared}
          placeholder={hint}
          inputMode={numeric ? 'numeric' : undefined}
          autoComplete="off"
          className="settings-text"
          onChange={(e) => onChange(e.target.value)}
          style={{ ...inputStyle, ...(numeric ? NUM : null), ...line }}
        />
      )}
    </Field>
  );
}

export interface LabelledProps {
  label: string;
  children: ReactNode;
}

export function Labelled({ label, children }: LabelledProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
      <span style={labelTextStyle}>{label}</span>
      {children}
    </div>
  );
}

export interface TickProps {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}

export function Tick({ checked, disabled, onChange, children }: TickProps) {
  return (
    <label
      className="admin-check"
      style={{
        width: 'auto',
        height: 'auto',
        minHeight: 44,
        gap: 10,
        justifyContent: 'flex-start',
        lineHeight: 1.6,
        color: C.label,
        cursor: disabled ? 'default' : 'pointer',
      }}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        style={{ flex: 'none' }}
      />
      <span>{children}</span>
    </label>
  );
}

export interface WarnSlotProps {
  msg: ReactNode;
  lines?: number;
}

export function WarnSlot({ msg, lines = 1 }: WarnSlotProps) {
  return (
    <div
      role={msg ? 'alert' : undefined}
      style={{
        minHeight: lines * 23,
        fontSize: T.sm,
        fontWeight: W.strong,
        color: C.danger,
        lineHeight: 1.6,
      }}
    >
      {msg}
    </div>
  );
}
