export function pageWindow(page: number, pages: number): (number | null)[] {
  const last = Math.max(1, Math.floor(pages) || 1);
  const at = Math.min(last, Math.max(1, Math.floor(page) || 1));
  if (last <= 7) return Array.from({ length: last }, (_, i) => i + 1);
  if (at <= 4) return [1, 2, 3, 4, 5, null, last];
  if (at >= last - 3) return [1, null, last - 4, last - 3, last - 2, last - 1, last];
  return [1, null, at - 1, at, at + 1, null, last];
}
