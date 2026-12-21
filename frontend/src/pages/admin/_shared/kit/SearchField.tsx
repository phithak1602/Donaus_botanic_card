import type { CSSProperties, InputHTMLAttributes } from 'react';
import { Icon } from '../icons';
import { C, RADIUS, T, field } from '../ui';

export interface SearchFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  width?: number;
  maxLength?: number;
  inputMode?: InputHTMLAttributes<HTMLInputElement>['inputMode'];
  style?: CSSProperties;
}

export function SearchField({
  label,
  value,
  onChange,
  placeholder,
  width = 360,
  maxLength = 40,
  inputMode,
  style,
}: SearchFieldProps) {
  return (
    <div
      role="search"
      data-tour="search"
      className="admin-search"
      style={{ position: 'relative', width, maxWidth: '100%', ...style }}
    >
      <span
        aria-hidden="true"
        style={{ position: 'absolute', left: 14, top: 12, color: C.label, pointerEvents: 'none', display: 'flex' }}
      >
        <Icon name="search" />
      </span>
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        maxLength={maxLength}
        inputMode={inputMode}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        style={{ ...field, padding: '0 46px 0 44px', fontSize: T.md }}
      />
      <button
        type="button"
        aria-label="ล้างคำค้น"
        title="ล้างคำค้น"
        onClick={(e) => {
          onChange('');
          e.currentTarget.parentElement?.querySelector('input')?.focus();
        }}
        style={{
          position: 'absolute',
          right: 0,
          top: 0,
          width: 44,
          height: 44,
          padding: 0,
          border: 0,
          borderRadius: RADIUS.md,
          background: 'transparent',
          color: C.muted,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          visibility: value ? 'visible' : 'hidden',
        }}
      >
        <Icon name="close" size={18} />
      </button>
    </div>
  );
}
