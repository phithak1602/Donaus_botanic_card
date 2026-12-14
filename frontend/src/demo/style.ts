// Shared look of the demo UI (lab build only): dashed yellow = "this is a demo, not the real system".
import type { CSSProperties } from 'react';
import type { QueryClient } from '@tanstack/react-query';

export const DEMO_NAV_TITLE = 'Demo Navigator · ทุกหน้าของ Botanic Card Quest';
export const DEMO_YELLOW = '#FFE066';
export const DEMO_INK = '#3A2E00';

export const demoButton: CSSProperties = {
  minHeight: 48,
  padding: '6px 12px',
  borderRadius: 12,
  border: `2px dashed ${DEMO_INK}`,
  background: DEMO_YELLOW,
  color: DEMO_INK,
  fontFamily: 'Sarabun, Prompt, sans-serif',
  fontWeight: 800,
  fontSize: 16,
  lineHeight: 1.2,
  cursor: 'pointer',
  textAlign: 'center',
};

/** session keys the app and the fixtures keep for a run through the pages */
const SESSION_KEYS = ['bcq.flow', 'bcq.pick', 'bcq.explore.alerted', 'bcq.fixture.playError', 'bcq.fixture.exploreError', 'bcq.demo.fab'];

/** "รีเซ็ตข้อมูลเดโม": forget the flow / picks / forced errors, the cached answers, and reload so the fixtures'
 *  in-memory state (orders, redeemed codes, staff sessions, duel) starts again. Demo + fixture flags stay on. */
export function resetDemoData(qc: QueryClient) {
  for (const k of SESSION_KEYS) sessionStorage.removeItem(k);
  localStorage.removeItem('bcq.shop.code');
  qc.clear();
  window.location.reload();
}
