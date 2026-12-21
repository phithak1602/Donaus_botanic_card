export interface LayerPlace {
  left: number;
  top: number;
  maxHeight: number;
}

const EDGE = 8;

export function placeLayer(
  anchor: { left: number; top: number; width: number; height: number },
  size: { width: number; height: number },
  view: { width: number; height: number },
  align: 'start' | 'end',
  gap = 4,
): LayerPlace {
  const maxHeight = view.height - EDGE * 2;
  const height = Math.min(size.height, maxHeight);
  const bottom = anchor.top + anchor.height;
  const left = align === 'end' ? anchor.left + anchor.width - size.width : anchor.left;
  const fitsBelow = bottom + gap + height <= view.height - EDGE;
  const fitsAbove = anchor.top - gap - height >= EDGE;
  const top = !fitsBelow && fitsAbove ? anchor.top - gap - height : bottom + gap;
  return {
    left: Math.max(EDGE, Math.min(left, view.width - EDGE - size.width)),
    top: Math.max(EDGE, Math.min(top, view.height - EDGE - height)),
    maxHeight,
  };
}
