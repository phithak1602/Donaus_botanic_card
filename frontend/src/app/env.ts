// Test modes used to compare pages with the design screenshots (docs: PROMPTS.md "ระบบตรวจความเหมือนดีไซน์").
//   ?fixture=design  → the API client answers with the design's sample data (no network)
//   ?visual=1        → animations frozen at 0.6 s, cursor hidden (how the screenshots were taken)
//   ?demo=1          → demo mode (see below), implies ?fixture=design
// They stick for the browser tab (sessionStorage) so in-app navigation keeps them.

function flag(name: string, value: string): boolean {
  if (typeof window === 'undefined') return false;
  const qs = new URLSearchParams(window.location.search);
  const key = `bcq.${name}`;
  if (qs.has(name)) {
    const on = qs.get(name) === value;
    if (on) sessionStorage.setItem(key, '1');
    else sessionStorage.removeItem(key);
    return on;
  }
  return sessionStorage.getItem(key) === '1';
}

export const LAB_ENABLED = import.meta.env.DEV || import.meta.env.VITE_ENABLE_LAB === 'true';
// ?demo=1 → demo mode for the tab (lab builds only, frontend/src/demo): fixture answers + the floating page navigator and
// the "เดโม:" simulate buttons; it also turns fixture mode on. ?demo=0 turns both off.
export const DEMO_MODE = LAB_ENABLED && flag('demo', '1');
if (LAB_ENABLED && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('demo')) {
  if (DEMO_MODE) sessionStorage.setItem('bcq.fixture', '1');
  else sessionStorage.removeItem('bcq.fixture');
}
export const FIXTURE_MODE = flag('fixture', 'design');
export const VISUAL_MODE = flag('visual', '1');

if (VISUAL_MODE && typeof document !== 'undefined') {
  const s = document.createElement('style');
  s.setAttribute('data-visual-mode', '');
  s.textContent =
    '*,*::before,*::after{animation-play-state:paused!important;animation-delay:-0.6s!important;caret-color:transparent!important;cursor:none!important;transition:none!important}';
  document.head.appendChild(s);
}

// ?anim=off (visual tests only): a few design screenshots were captured with animations switched off
// (elements at their resting state), e.g. Main. e2e/visual/pages.ts marks those pages with anim: 'off'.
if (VISUAL_MODE && typeof document !== 'undefined' && new URLSearchParams(location.search).get('anim') === 'off') {
  const s = document.createElement('style');
  s.textContent = '*,*::before,*::after{animation:none!important}';
  document.head.appendChild(s);
}

// SVG SMIL animations (<animate>, <animateTransform>) ignore CSS: freeze every <svg> at 0.6 s too
// (or at ?smil=<seconds>: the design screenshots froze CSS only, so SMIL ran on; e2e/visual/pages.ts keeps the time).
const SMIL_TIME =
  Number(new URLSearchParams(typeof location === 'undefined' ? '' : location.search).get('smil') ?? 0.6) || 0.6;
if (VISUAL_MODE && typeof document !== 'undefined') {
  const freeze = (root: ParentNode) =>
    root.querySelectorAll?.('svg').forEach((svg) => {
      if (svg.ownerSVGElement) return; // only outermost <svg> has its own timeline
      try {
        svg.pauseAnimations();
        svg.setCurrentTime(SMIL_TIME);
      } catch {
        /* not an SVG timeline */
      }
    });
  const start = () => {
    freeze(document);
    new MutationObserver((list) => {
      for (const m of list)
        m.addedNodes.forEach(
          (n) =>
            n instanceof Element && (n.tagName.toLowerCase() === 'svg' ? freeze(n.parentNode ?? document) : freeze(n)),
        );
    }).observe(document.body, { childList: true, subtree: true });
  };
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);
}

// ?designfont=fallback (visual tests only): some design screenshots were taken before Prompt loaded, so the
// comparison uses the same system fallback font to check layout, colours and sizes.
const DESIGN_FONT = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('designfont');
if (VISUAL_MODE && DESIGN_FONT) {
  const f = document.createElement('style');
  const family = DESIGN_FONT === 'fallback' ? 'Arial,Tahoma,sans-serif' : DESIGN_FONT.replace(/[^\w ,-]/g, '');
  f.textContent = `*{font-family:${family}!important}`;
  document.head.appendChild(f);
}
