export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function frameCrop(videoW: number, videoH: number, shown: Box, frame: Box, margin = 0.1): Crop | null {
  if (videoW <= 0 || videoH <= 0 || shown.width <= 0 || shown.height <= 0 || frame.width <= 0 || frame.height <= 0) return null;
  const scale = Math.max(shown.width / videoW, shown.height / videoH);
  const originX = shown.left + (shown.width - videoW * scale) / 2;
  const originY = shown.top + (shown.height - videoH * scale) / 2;
  const pad = Math.max(frame.width, frame.height) * margin;
  const x0 = Math.max(0, (frame.left - pad - originX) / scale);
  const y0 = Math.max(0, (frame.top - pad - originY) / scale);
  const x1 = Math.min(videoW, (frame.left + frame.width + pad - originX) / scale);
  const y1 = Math.min(videoH, (frame.top + frame.height + pad - originY) / scale);
  if (x1 - x0 < 16 || y1 - y0 < 16) return null;
  return { x: Math.round(x0), y: Math.round(y0), w: Math.round(x1 - x0), h: Math.round(y1 - y0) };
}

export function nearestToCentre<T extends { rawValue: string; boundingBox?: { x: number; y: number; width: number; height: number } }>(found: T[], w: number, h: number): T | undefined {
  let best: T | undefined;
  let bestD = Infinity;
  for (const c of found) {
    const b = c.boundingBox;
    const d = b ? Math.hypot(b.x + b.width / 2 - w / 2, b.y + b.height / 2 - h / 2) : Infinity;
    if (!best || d < bestD) {
      best = c;
      bestD = d;
    }
  }
  return best;
}
