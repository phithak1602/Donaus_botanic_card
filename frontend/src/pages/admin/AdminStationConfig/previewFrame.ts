import type { CSSProperties } from 'react';
import { C } from '../_shared/ui';

export const PHONE = { width: 390, height: 844 } as const;

export type PreviewView = 'intro' | 'station';

export const FRAME: CSSProperties = {
  position: 'relative',
  width: 'min(100%, 340px, max(240px, 100vw - 460px))',
  aspectRatio: `${PHONE.width} / ${PHONE.height}`,
  margin: '0 auto',
  borderRadius: 36,
  overflow: 'hidden',
  background: C.line,
};
