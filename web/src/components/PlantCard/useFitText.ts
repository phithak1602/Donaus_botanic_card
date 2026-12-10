// Shrinks a text box's font size until it fits (names, facts in 3 languages). Measures in unscaled px,
// so it works inside the transform: scale() of the card.
import { useLayoutEffect, useRef } from 'react';

export function useFitText<T extends HTMLElement>(deps: unknown[], max: number, min: number, multiline = false) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      let size = max;
      el.style.fontSize = `${size}px`;
      const over = () => (multiline ? el.scrollHeight > el.clientHeight + 1 : el.scrollWidth > el.clientWidth + 1);
      while (over() && size > min) {
        size -= 2;
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    let alive = true;
    document.fonts?.ready.then(() => alive && fit());
    return () => {
      alive = false;
    };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}
