export function pageScale(): number {
  const root = document.documentElement;
  const shown = root.getBoundingClientRect().width;
  if (!shown || !root.offsetWidth) return 1;
  const scale = shown / root.offsetWidth;
  return Math.abs(scale - 1) < 0.005 ? 1 : scale;
}

export function screenBox(el: Element) {
  const scale = pageScale();
  const r = el.getBoundingClientRect();
  const left = r.left / scale;
  const top = r.top / scale;
  const width = r.width / scale;
  const height = r.height / scale;
  return { left, top, width, height, bottom: top + height };
}

export function viewSize() {
  const scale = pageScale();
  return {
    width: (document.documentElement.getBoundingClientRect().width || window.innerWidth) / scale,
    height: window.innerHeight / scale,
  };
}
