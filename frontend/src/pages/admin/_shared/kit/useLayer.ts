import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { C, RADIUS, SANS, T, W } from '../ui';
import { placeLayer, type LayerPlace } from './placeLayer';

interface LayerOptions {
  open: boolean;
  onClose: () => void;
  align: 'start' | 'end';
  gap?: number;
  closeOnScroll?: boolean;
}

export interface Layer {
  opener: RefObject<HTMLButtonElement | null>;
  layer: RefObject<HTMLDivElement | null>;
  host: () => HTMLElement;
  placed: boolean;
  style: CSSProperties;
  refocus: () => void;
}

export function useLayer({ open, onClose, align, gap, closeOnScroll = false }: LayerOptions): Layer {
  const opener = useRef<HTMLButtonElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<LayerPlace | null>(null);

  const measure = useCallback(() => {
    const el = layer.current;
    if (!opener.current || !el) return;
    setPlace(
      placeLayer(
        opener.current.getBoundingClientRect(),
        { width: el.offsetWidth, height: el.scrollHeight || el.offsetHeight },
        { width: document.documentElement.clientWidth || window.innerWidth, height: window.innerHeight },
        align,
        gap,
      ),
    );
  }, [align, gap]);

  useLayoutEffect(() => {
    if (open) measure();
    else setPlace(null);
  }, [open, measure]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      const t = e.target as Node;
      if (!opener.current?.contains(t) && !layer.current?.contains(t)) onClose();
    };
    const scrolled = (e: Event) => {
      if (e.target instanceof Node && layer.current?.contains(e.target)) return;
      if (closeOnScroll) onClose();
      else measure();
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('scroll', scrolled, true);
    window.addEventListener('resize', measure);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('scroll', scrolled, true);
      window.removeEventListener('resize', measure);
    };
  }, [open, onClose, measure, closeOnScroll]);

  return {
    opener,
    layer,
    host: () => opener.current?.closest('dialog') ?? document.body,
    placed: place !== null,
    refocus: () => opener.current?.focus({ preventScroll: true }),
    style: {
      position: 'fixed',
      left: place?.left ?? 0,
      top: place?.top ?? 0,
      maxHeight: place?.maxHeight,
      overflowY: 'auto',
      zIndex: 60,
      opacity: place ? 1 : 0,
      boxSizing: 'border-box',
      borderRadius: RADIUS.md,
      background: C.white,
      color: C.label,
      fontFamily: SANS,
      fontSize: T.md,
      fontWeight: W.regular,
      lineHeight: 1.6,
    },
  };
}
