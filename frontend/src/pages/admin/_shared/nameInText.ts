const THAI_EDGE = /[\u0E00-\u0E7F]/;

export function nameInText(name: string): string {
  const letters = [...name];
  const before = THAI_EDGE.test(letters[0] ?? '') ? '' : ' ';
  const after = THAI_EDGE.test(letters.at(-1) ?? '') ? '' : ' ';
  return `${before}${name}${after}`;
}
