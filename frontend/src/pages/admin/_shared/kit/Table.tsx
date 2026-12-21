import type { CSSProperties, ReactNode, ThHTMLAttributes } from 'react';
import { C, T, W } from '../ui';

export const tableStyle: CSSProperties = {
  width: '100%',
  borderCollapse: 'separate',
  borderSpacing: 0,
  fontSize: T.md,
  lineHeight: 1.6,
  fontVariantNumeric: 'tabular-nums',
};

export function tdStyle(align: 'left' | 'right' | 'center' = 'left'): CSSProperties {
  return {
    padding: '12px 16px',
    borderBottom: `1px solid ${C.rowLine}`,
    textAlign: align,
    verticalAlign: 'middle',
    color: C.label,
  };
}

export function cellKey(align: 'left' | 'right' | 'center' = 'left'): CSSProperties {
  return { ...tdStyle(align), fontWeight: W.strong, color: C.ink };
}

export interface TableWrapProps {
  minWidth?: number;
  maxHeight?: string;
  label?: string;
  children: ReactNode;
}

export function TableWrap({ minWidth = 640, maxHeight = '70vh', label, children }: TableWrapProps) {
  return (
    <div
      className="admin-table"
      tabIndex={0}
      role="group"
      aria-label={label}
      style={{ maxHeight, margin: '0 -24px', padding: '0 24px' }}
    >
      <table aria-label={label} style={{ ...tableStyle, minWidth }}>
        {children}
      </table>
    </div>
  );
}

export interface ThProps extends ThHTMLAttributes<HTMLTableCellElement> {
  align?: 'left' | 'right' | 'center';
}

export function Th({ align = 'left', style, children, ...rest }: ThProps) {
  return (
    <th
      scope="col"
      {...rest}
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 1,
        background: C.white,
        padding: '12px 16px',
        borderBottom: `1px solid ${C.line}`,
        textAlign: align,
        fontSize: T.sm,
        fontWeight: W.regular,
        color: C.muted,
        lineHeight: 1.6,
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      {children}
    </th>
  );
}
