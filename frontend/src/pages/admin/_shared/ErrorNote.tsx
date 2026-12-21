import type { ReactNode } from 'react';
import { C, T, W } from './ui';

interface ErrorNoteProps {
  children: ReactNode;
}

export default function ErrorNote({ children }: ErrorNoteProps) {
  return (
    <div
      role={children ? 'alert' : undefined}
      style={{ minHeight: 23, marginBottom: 6, fontSize: T.sm, fontWeight: W.strong, lineHeight: 1.6, color: C.danger }}
    >
      {children}
    </div>
  );
}
