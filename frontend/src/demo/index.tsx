// Demo mode gate (docs: ?demo=1, see app/env.ts). The owner clicks through every page on a phone or a computer with
// the fixture API and simulated device input (QR scan, payment, OTP, GPS, camera, staff login).
// CLAUDE.md forbids the design's "ต้นแบบ:" buttons in real code, so everything here is for lab builds only:
// BUILD_ON is written out in this file (not imported) so Vite folds it to `false` in the production build and the
// two lazy imports below — the only way into the demo UI — are dropped with no chunk emitted.
import { lazy, Suspense, type ComponentType, type CSSProperties } from 'react';
import type { createBrowserRouter } from 'react-router';
import { DEMO_MODE, VISUAL_MODE } from '@/app/env';
import type { DemoApi, DemoPage } from './bridge';

const BUILD_ON = import.meta.env.DEV || import.meta.env.VITE_ENABLE_LAB === 'true';

/** demo UI is shown: lab build, the tab entered ?demo=1, and never in visual tests */
export const DEMO_UI = BUILD_ON && DEMO_MODE && !VISUAL_MODE;

export interface DemoRootProps {
  router: ReturnType<typeof createBrowserRouter>;
}
export interface DemoSlotProps {
  page: DemoPage;
  api?: DemoApi;
  /** fixed at the right edge (collapsible), for full-screen pages such as the games */
  float?: boolean;
  style?: CSSProperties;
}

const RootImpl: ComponentType<DemoRootProps> | null = BUILD_ON ? lazy(() => import('./DemoRoot')) : null;
const SlotImpl: ComponentType<DemoSlotProps> | null = BUILD_ON ? lazy(() => import('./DemoSlotImpl')) : null;

/** Floating demo button + page navigator (mounted once in App). */
export function DemoRoot(p: DemoRootProps) {
  if (!RootImpl || !DEMO_UI) return null;
  return (
    <Suspense fallback={null}>
      <RootImpl {...p} />
    </Suspense>
  );
}

/** The "เดโม: …" simulate buttons of one page, where that page puts them (nothing outside demo mode). */
export function DemoSlot(p: DemoSlotProps) {
  if (!SlotImpl || !DEMO_UI) return null;
  return (
    <Suspense fallback={null}>
      <SlotImpl {...p} />
    </Suspense>
  );
}
