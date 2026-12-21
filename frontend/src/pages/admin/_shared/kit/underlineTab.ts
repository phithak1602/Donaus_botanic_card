import type { CSSProperties } from 'react';
import { C, SANS, T, W } from '../ui';

export function tabStyle(on: boolean): CSSProperties {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    height: 44,
    padding: '0 4px',
    border: 0,
    borderRadius: 0,
    background: 'transparent',
    boxShadow: on ? `inset 0 -3px 0 ${C.green}` : `inset 0 -1px 0 ${C.field}`,
    color: on ? C.green : C.muted,
    fontFamily: SANS,
    fontSize: T.md,
    fontWeight: W.strong,
    lineHeight: 1.6,
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    transition: 'color 150ms',
  };
}
