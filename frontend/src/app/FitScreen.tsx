// Phone frame for the player and shop pages (owner, 2026-12-07: "Safari: the page scrolls up and down, fit it to
// the screen"). The designs are 390 × 844, but Safari shows only ~550 (iPhone SE) to ~740 (Pro Max) px under its
// address bar and toolbar, so most pages were taller than the screen: the whole document scrolled, rubber-banded
// and showed the dark body behind it.
//
//   • The document never scrolls (html.fit-shell, styles/base.css): no bounce, Safari's toolbars stay put, so the
//     screen height stays the same while playing. Each page lives in a frame of exactly the visible screen.
//   • mode "fit" (one-screen pages): a page taller than the frame is zoomed down (CSS zoom, down to FIT_FLOOR) so
//     the whole design, buttons included, fits the screen. Only below the floor (very small screens, landscape)
//     does the rest scroll inside the frame. Pages that fit already are untouched (zoom 1).
//   • mode "scroll" (long lists: cards, ranks, history…): normal size, scrolls inside the frame.
//   • mode "none" (mini games, camera pages): the frame only; they size themselves to the screen.
// The page's root gets min-height = the frame height (in its own zoomed units) instead of 100dvh (CSS in base.css),
// so its background always fills the screen exactly. Visual mode (?visual=1) renders the page alone, as before, so
// the design comparisons stay full-page.
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { VISUAL_MODE } from './env';

export type FitMode = 'fit' | 'scroll' | 'none';

/** smallest zoom for "fit" pages (16 px text → 12 px); below it the page scrolls instead */
export const FIT_FLOOR = 0.75;

export const PAGE_WIDTH = 480;

export function pageWidthAt(zoom: number): number {
  return PAGE_WIDTH / zoom;
}

/** zoom that makes `natural` px of content fit `avail` px (1 = fits already), not below FIT_FLOOR */
export function fitZoom(natural: number, avail: number): number {
  if (!(natural > 0) || !(avail > 0) || natural <= avail + 0.5) return 1;
  return Math.max(FIT_FLOOR, Math.floor((avail / natural) * 1000) / 1000);
}

let shellUsers = 0;
let viewportPatched = false;

/** iOS zooms the page in when a text field under 16 px gets focus; a zoomed page has smaller fields, so stop that
 *  auto-zoom on iOS only. iOS (10+) still lets people pinch-zoom with maximum-scale=1; Android keeps the meta as is. */
function patchIosViewport() {
  if (viewportPatched) return;
  viewportPatched = true;
  const ios =
    /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (ios && meta && !/maximum-scale/.test(meta.content)) meta.content += ', maximum-scale=1';
}

const TYPING =
  'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea, select, [contenteditable="true"]';

export function FitScreen({ mode, children }: { mode: FitMode; children: ReactNode }) {
  if (VISUAL_MODE) return <>{children}</>;
  return <Frame mode={mode}>{children}</Frame>;
}

function Frame({ mode, children }: { mode: FitMode; children: ReactNode }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef<HTMLDivElement>(null);
  const startRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const html = document.documentElement;
    if (shellUsers++ === 0) html.classList.add('fit-shell');
    patchIosViewport();
    return () => {
      if (--shellUsers === 0) html.classList.remove('fit-shell');
    };
  }, []);

  useLayoutEffect(() => {
    const frame = frameRef.current!;
    const el = zoomRef.current!;
    const start = startRef.current!;
    const end = endRef.current!;
    let current = 0;
    let lastAvail = 0;

    const apply = (z: number, avail: number) => {
      el.style.zoom = z === 1 ? '' : String(z);
      el.style.setProperty('--fit-h', `${avail / z}px`);
      el.style.setProperty('--fit-w', `${pageWidthAt(z)}px`);
    };
    /** rendered height of the page at zoom z without its min-height (unzoomed sentinels, frame px) */
    const natural = (z: number, avail: number) => {
      apply(z, avail);
      el.classList.add('fit-measure');
      const h = end.offsetTop - start.offsetTop;
      el.classList.remove('fit-measure');
      return h;
    };

    const fit = () => {
      raf = 0;
      const cs = getComputedStyle(frame);
      const avail = frame.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      if (!(avail > 0)) return;
      // the keyboard is up (Android shrinks the window): keep the page as it is while typing
      const typing =
        document.activeElement instanceof HTMLElement &&
        el.contains(document.activeElement) &&
        document.activeElement.matches(TYPING);
      if (typing && current) return;
      let z = 1;
      if (mode === 'fit') {
        const h1 = natural(1, avail);
        z = fitZoom(h1, avail);
        // a wider zoomed page wraps less text: refine a couple of times
        for (let i = 0; i < 3 && z < 1 && z > FIT_FLOOR; i++) {
          const h = natural(z, avail);
          if (h <= avail + 0.5) break;
          z = Math.max(FIT_FLOOR, Math.floor(z * (avail / h) * 1000) / 1000);
        }
      }
      apply(z, avail);
      // the page is at most 480 wide: on a wider screen the frame shows at its sides, and the frame shows
      // under the iPhone status bar when installed on the home screen, so the frame takes the page's colour
      const root = el.firstElementChild;
      const bg = root ? getComputedStyle(root).backgroundColor : '';
      frame.style.backgroundColor = bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent' ? bg : '';
      if (z !== current || avail !== lastAvail) frame.dataset.fitZoom = String(z);
      current = z;
      lastAvail = avail;
    };

    let raf = 0;
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(fit);
    };
    fit();

    const ro = new ResizeObserver(schedule);
    ro.observe(frame);
    ro.observe(el);
    // text, data and images arriving change the height without resizing the (min-height) page root
    const mo = mode === 'fit' ? new MutationObserver(schedule) : null;
    mo?.observe(el, { childList: true, subtree: true, characterData: true });
    el.addEventListener('load', schedule, true);
    el.addEventListener('focusout', schedule);
    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);
    document.fonts?.addEventListener?.('loadingdone', schedule);
    void document.fonts?.ready.then(schedule);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      mo?.disconnect();
      el.removeEventListener('load', schedule, true);
      el.removeEventListener('focusout', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      document.fonts?.removeEventListener?.('loadingdone', schedule);
    };
  }, [mode]);

  return (
    <div ref={frameRef} className="fit-frame" data-fit={mode}>
      <div ref={startRef} aria-hidden="true" style={{ height: 0 }} />
      <div ref={zoomRef} className="fit-zoom">
        {children}
      </div>
      <div ref={endRef} aria-hidden="true" style={{ height: 0 }} />
    </div>
  );
}
