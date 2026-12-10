// Demo navigator (lab build + ?demo=1 only, lazy chunk): a small round button (bottom-left, draggable) that opens a
// full-height sheet listing every page with sample ids the fixtures answer, a search box, the language switch,
// "รีเซ็ตข้อมูลเดโม" and "ออกจากโหมดเดโม". Mounted once by App outside the routes, so it drives the data router.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import type { Lang } from '@bcq/shared';
import { LANGS, LANG_LABEL, setLang } from '@/i18n';
import type { DemoRootProps } from './index';
import { DEMO_ENTRY_COUNT, DEMO_GROUPS, type DemoEntry } from './entries';
import { DEMO_INK, DEMO_NAV_TITLE, DEMO_YELLOW, resetDemoData } from './style';

const POS_KEY = 'bcq.demo.fab';
const FAB = 52;

type Pos = { x: number; y: number };

function readPos(): Pos | null {
  try {
    const p = JSON.parse(sessionStorage.getItem(POS_KEY) ?? 'null') as Pos | null;
    return p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : null;
  } catch {
    return null;
  }
}
const clampPos = (p: Pos): Pos => ({
  x: Math.min(Math.max(4, p.x), window.innerWidth - FAB - 4),
  y: Math.min(Math.max(4, p.y), window.innerHeight - FAB - 4),
});

export default function DemoRoot({ router }: DemoRootProps) {
  const [open, setOpen] = useState(false);
  const loc = useSyncExternalStore(
    (f) => router.subscribe(f),
    () => router.state.location,
  );
  const here = loc.pathname + loc.search;

  // draggable button: a press that moves more than 6 px is a drag, else a tap
  const [pos, setPos] = useState<Pos | null>(readPos);
  const drag = useRef<{ dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(null);
  const onDown = (e: RPointerEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top, sx: e.clientX, sy: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: RPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return;
    d.moved = true;
    setPos(clampPos({ x: e.clientX - d.dx, y: e.clientY - d.dy }));
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) {
      setPos((p) => {
        if (p) sessionStorage.setItem(POS_KEY, JSON.stringify(p));
        return p;
      });
    } else setOpen(true);
  };
  useEffect(() => {
    const fit = () => setPos((p) => (p ? clampPos(p) : p));
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const fabStyle: CSSProperties = {
    position: 'fixed',
    zIndex: 2147483000,
    width: FAB,
    height: FAB,
    borderRadius: '50%',
    border: `3px dashed ${DEMO_INK}`,
    background: DEMO_YELLOW,
    color: DEMO_INK,
    fontFamily: 'Sarabun, Prompt, sans-serif',
    fontWeight: 900,
    fontSize: 13,
    lineHeight: 1,
    padding: 0,
    boxShadow: '0 4px 14px rgba(0,0,0,.35)',
    touchAction: 'none',
    cursor: 'grab',
    opacity: 0.92,
    ...(pos ? { left: pos.x, top: pos.y } : { left: 8, bottom: 'calc(112px + env(safe-area-inset-bottom, 0px))' }),
  };

  return (
    <>
      {!open && (
        <button type="button" data-demo-fab="" aria-label="เปิด Demo Navigator" title="เดโม: ไปหน้าไหนก็ได้ (ลากย้ายได้)" style={fabStyle} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => (drag.current = null)}>
          เดโม
        </button>
      )}
      {open && <Sheet here={here} onClose={() => setOpen(false)} go={(e) => {
        setOpen(false);
        void router.navigate(e.to, e.state === undefined ? undefined : { state: e.state });
      }} />}
    </>
  );
}

function Sheet({ here, onClose, go }: { here: string; onClose(): void; go(e: DemoEntry): void }) {
  const { i18n } = useTranslation();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return DEMO_GROUPS;
    return DEMO_GROUPS.map((g) => ({
      ...g,
      entries: g.entries.filter((e) => `${g.title} ${e.label} ${e.to} ${e.design ?? ''}`.toLowerCase().includes(s)),
    })).filter((g) => g.entries.length);
  }, [q]);
  const shown = groups.reduce((n, g) => n + g.entries.length, 0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    // bring the current page into view
    list.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'center' });
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const btn: CSSProperties = { minHeight: 48, padding: '0 14px', borderRadius: 12, border: `2px solid ${DEMO_INK}`, background: '#FFFDF8', color: DEMO_INK, fontWeight: 800, fontSize: 16, fontFamily: 'inherit', cursor: 'pointer' };

  return (
    <div data-demo-sheet="" role="dialog" aria-modal="true" aria-label={DEMO_NAV_TITLE} style={{ position: 'fixed', inset: 0, zIndex: 2147483001, background: 'rgba(14,36,25,.55)', display: 'flex', fontFamily: 'Sarabun, Prompt, sans-serif', color: DEMO_INK }} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div style={{ width: '100%', maxWidth: 520, height: '100dvh', background: '#FFF8DC', borderRight: `4px dashed ${DEMO_INK}`, boxSizing: 'border-box', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '12px 14px 10px', borderBottom: `2px dashed ${DEMO_INK}`, background: DEMO_YELLOW, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h2 style={{ margin: 0, flex: 1, fontSize: 18, lineHeight: 1.25, fontWeight: 900 }}>{DEMO_NAV_TITLE}</h2>
            <button type="button" aria-label="ปิด" onClick={onClose} style={{ ...btn, width: 48, padding: 0, fontSize: 22 }}>
              ✕
            </button>
          </div>
          <div style={{ fontSize: 14 }}>
            ไม่ใช้ระบบจริง (ข้อมูลตัวอย่าง) · {DEMO_ENTRY_COUNT} หน้า · อยู่ที่ <code style={{ fontSize: 13 }}>{here}</code>
          </div>
          <input
            type="search"
            data-demo-search=""
            placeholder="ค้นหาหน้า ชื่อดีไซน์ หรือ path"
            aria-label="ค้นหาหน้า"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            style={{ height: 48, borderRadius: 12, border: `2px solid ${DEMO_INK}`, padding: '0 12px', fontSize: 16, fontFamily: 'inherit', background: '#FFFFFF', color: DEMO_INK }}
          />
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 14, fontWeight: 800 }}>ภาษา</span>
            {LANGS.map((l: Lang) => (
              <button key={l} type="button" aria-pressed={i18n.language === l} onClick={() => void setLang(l)} style={{ ...btn, minHeight: 40, background: i18n.language === l ? DEMO_INK : '#FFFDF8', color: i18n.language === l ? '#FFFDF8' : DEMO_INK }}>
                {LANG_LABEL[l]}
              </button>
            ))}
          </div>
        </div>
        <div ref={list} style={{ flex: 1, overflowY: 'auto', padding: '6px 14px 14px', overscrollBehavior: 'contain' }}>
          {shown === 0 && <p style={{ fontSize: 16 }}>ไม่พบหน้าที่ตรงกับ “{q}”</p>}
          {groups.map((g) => (
            <section key={g.title}>
              <h3 style={{ margin: '14px 0 6px', fontSize: 15, fontWeight: 900, textTransform: 'none' }}>
                {g.title} <span style={{ fontWeight: 600, opacity: 0.7 }}>({g.entries.length})</span>
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {g.entries.map((e) => {
                  const cur = e.to === here;
                  return (
                    <button
                      key={e.to + e.label}
                      type="button"
                      data-demo-entry={e.to}
                      aria-current={cur ? 'page' : undefined}
                      onClick={() => go(e)}
                      style={{ ...btn, textAlign: 'left', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 1, padding: '6px 12px', background: cur ? '#FBE7A1' : '#FFFFFF', borderWidth: cur ? 3 : 2 }}
                    >
                      <span>{e.label}</span>
                      <span style={{ fontSize: 13, fontWeight: 600, opacity: 0.7, wordBreak: 'break-all' }}>
                        {e.to}
                        {e.design ? ` · ${e.design}` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
        <div style={{ padding: '10px 14px calc(10px + env(safe-area-inset-bottom, 0px))', borderTop: `2px dashed ${DEMO_INK}`, background: DEMO_YELLOW, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" data-demo-reset="" onClick={() => resetDemoData(qc)} style={{ ...btn, flex: 1 }}>
            รีเซ็ตข้อมูลเดโม
          </button>
          <button type="button" data-demo-exit="" onClick={() => window.location.assign('/?demo=0')} style={{ ...btn, flex: 1, background: DEMO_INK, color: '#FFFDF8' }}>
            ออกจากโหมดเดโม
          </button>
          <a href="/lab" style={{ ...btn, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>
            Game Lab
          </a>
        </div>
      </div>
    </div>
  );
}
