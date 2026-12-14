// Turn the card in 3D (owner, 2026-12-09: "let me rotate the card"). Drag sideways to spin it around (up/down tilts
// it a little), let go and it settles on the nearest side; a tap flips it. One PlantCard is drawn: past 90° it
// switches to the back, itself turned 180° so the text reads the right way, which looks the same as a two-faced
// card. `side` stays in step with the front/back tabs both ways (CardDetail); without `side` it keeps its own (the
// reveal pages: Result, ExploreResult, SignScan; owner 2026-12-10 "the card cannot be turned" there).
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';

type Side = 'front' | 'back';

const faceOf = (deg: number): Side => {
  const n = ((deg % 360) + 360) % 360;
  return n > 90 && n < 270 ? 'back' : 'front';
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function SpinCard({ side: asked, onSide, sway = true, children }: { side?: Side; onSide?: (s: Side) => void; sway?: boolean; children: (face: Side) => ReactNode }) {
  const [rot, setRot] = useState(asked === 'back' ? 180 : 0);
  const [tiltX, setTiltX] = useState(0);
  const [drag, setDrag] = useState(false);
  const start = useRef<{ x: number; y: number; rot: number; moved: boolean; lastX: number; v: number } | null>(null);
  const face = faceOf(rot);
  const side = asked ?? face;

  // a tab press turns the card the short way to the asked side
  useEffect(() => {
    if (start.current) return;
    setRot((r) => (faceOf(r) === side ? r : r + 180));
  }, [side]);

  const settle = (target: number) => {
    start.current = null;
    setDrag(false);
    setTiltX(0);
    setRot(target);
    const f = faceOf(target);
    if (f !== side) onSide?.(f);
  };

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    start.current = { x: e.clientX, y: e.clientY, rot, moved: false, lastX: e.clientX, v: 0 };
    setDrag(true);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const s = start.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (!s.moved && Math.abs(dx) + Math.abs(dy) > 6) s.moved = true;
    if (!s.moved) return;
    s.v = e.clientX - s.lastX;
    s.lastX = e.clientX;
    setRot(s.rot + dx * 0.7);
    setTiltX(clamp(-dy * 0.25, -18, 18));
  };
  const up = () => {
    const s = start.current;
    if (!s) return;
    if (!s.moved) return settle(s.rot + 180);
    // a flick carries on to the next side
    const flick = Math.abs(s.v) > 8 ? Math.sign(s.v) * 90 : 0;
    settle(Math.round((rot + flick) / 180) * 180);
  };
  const cancel = () => {
    const s = start.current;
    if (s) settle(Math.round(rot / 180) * 180);
  };

  return (
    <div
      data-testid="spin-card"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
      style={{ perspective: 1100, touchAction: 'none', cursor: drag ? 'grabbing' : 'grab', userSelect: 'none', WebkitUserSelect: 'none' }}
    >
      <div style={{ animation: drag || !sway ? 'none' : 'tilt__CardDetail 5s ease-in-out infinite' }}>
        <div style={{ transformStyle: 'preserve-3d', transform: `rotateX(${tiltX}deg) rotateY(${rot}deg)`, transition: drag ? 'none' : 'transform .55s cubic-bezier(.2, .8, .3, 1.15)' }}>
          <div style={{ transform: face === 'back' ? 'rotateY(180deg)' : undefined }}>{children(face)}</div>
        </div>
      </div>
    </div>
  );
}
