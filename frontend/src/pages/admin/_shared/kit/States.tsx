import type { CSSProperties, ReactNode } from 'react';
import { C, RADIUS, T, W, errorText } from '../ui';
import { Button } from './Button';

export interface SkeletonProps {
  width?: number | string;
  height?: number;
  radius?: number;
  style?: CSSProperties;
}

export function Skeleton({ width = '100%', height = 16, radius = RADIUS.sm, style }: SkeletonProps) {
  return (
    <span
      aria-hidden="true"
      className="bcq-skeleton"
      style={{ display: 'block', width, height, borderRadius: radius, background: C.rowLine, ...style }}
    />
  );
}

export interface SkeletonRowsProps {
  rows?: number;
  height?: number;
  label?: string;
}

export function SkeletonRows({ rows = 5, height = 22, label = 'กำลังโหลดข้อมูล' }: SkeletonRowsProps) {
  return (
    <div
      role="status"
      aria-label={label}
      style={{ display: 'flex', flexDirection: 'column', gap: 14, padding: '6px 0' }}
    >
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={height} width={i % 3 === 2 ? '72%' : '100%'} />
      ))}
    </div>
  );
}

export interface EmptyStateProps {
  title: ReactNode;
  hint?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ title, hint, action }: EmptyStateProps) {
  return (
    <div
      style={{
        padding: '28px 12px',
        textAlign: 'center',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 8,
      }}
    >
      <div style={{ fontSize: T.md, fontWeight: W.strong, color: C.label, lineHeight: 1.6 }}>{title}</div>
      {hint ? <div style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6, maxWidth: 460 }}>{hint}</div> : null}
      {action ? <div style={{ marginTop: 4 }}>{action}</div> : null}
    </div>
  );
}

export interface LoadErrorProps {
  error: unknown;
  onRetry?: () => void;
  retrying?: boolean;
}

export function LoadError({ error, onRetry, retrying = false }: LoadErrorProps) {
  return (
    <div role="alert" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: '12px 0' }}>
      <span style={{ fontSize: T.sm, fontWeight: W.strong, color: C.danger, lineHeight: 1.6 }}>{errorText(error)}</span>
      {onRetry ? (
        <Button size="sm" busy={retrying} onClick={onRetry}>
          ลองโหลดอีกครั้ง
        </Button>
      ) : null}
    </div>
  );
}
