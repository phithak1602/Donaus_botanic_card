// Renders one page's "เดโม: …" buttons (lab build + ?demo=1 only, lazy chunk). Inline by default — pages put the slot
// where the design had its "ต้นแบบ:" box or under their own controls — or `float`: a collapsible tab fixed at the
// right edge for full-screen pages (games, map, duel) so it never covers their controls.
import { useEffect, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router';
import { setDemoValue } from './bridge';
import type { DemoSlotProps } from './index';
import { sectionsFor } from './actions';
import { DEMO_INK, DEMO_YELLOW, demoButton } from './style';

export default function DemoSlotImpl({ page, api = {}, float, style }: DemoSlotProps) {
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // a simulated walk ends with the game page
  useEffect(() => (page === 'play' ? () => setDemoValue('play.walking', false) : undefined), [page]);

  const sections = sectionsFor(page, { nav, api });
  const run = async (f: () => unknown) => {
    if (busy) return;
    setBusy(true);
    try {
      await f();
    } catch {
      /* the page shows its own error */
    } finally {
      setBusy(false);
    }
  };

  const body = (
    <div data-demo-slot={page} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 10, borderRadius: 14, border: `2px dashed ${DEMO_INK}`, background: 'rgba(255, 248, 220, 0.96)', color: DEMO_INK, fontFamily: 'Sarabun, Prompt, sans-serif', boxSizing: 'border-box', width: '100%', ...(float ? {} : style) }}>
      {sections.map((s) => {
        const grid = s.actions.every((a) => a.short);
        return (
          <div key={s.title} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontWeight: 900, fontSize: 14 }}>{s.title}</div>
            <div style={grid ? { display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 } : { display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {s.actions.map((a) => (
                <button key={a.label} type="button" data-demo-action={a.label} disabled={busy} onClick={() => void run(a.run)} style={{ ...demoButton, ...(grid ? { padding: 0 } : { flex: '1 1 auto' }), opacity: busy ? 0.6 : 1 }}>
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );

  if (!float) return body;
  const tab: CSSProperties = { ...demoButton, minHeight: 48, width: 44, padding: 0, borderRadius: '12px 0 0 12px', borderRight: 'none', writingMode: 'vertical-rl', fontSize: 15, boxShadow: '0 3px 10px rgba(0,0,0,.3)' };
  return (
    <div style={{ position: 'fixed', right: 0, top: '38%', zIndex: 2147482000, display: 'flex', alignItems: 'flex-start', maxWidth: 'calc(100vw - 8px)', ...style }}>
      <button type="button" data-demo-toggle={page} aria-expanded={open} onClick={() => setOpen((o) => !o)} style={{ ...tab, height: 96, background: DEMO_YELLOW }}>
        {open ? 'ปิด ▸' : '◂ เดโม'}
      </button>
      {open && <div style={{ width: 280, maxWidth: 'calc(100vw - 56px)', maxHeight: '60dvh', overflowY: 'auto', boxShadow: '0 4px 16px rgba(0,0,0,.35)', borderRadius: '0 0 0 14px' }}>{body}</div>}
    </div>
  );
}
