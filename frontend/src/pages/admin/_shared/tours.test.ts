import { describe, expect, it } from 'vitest';
import { TOURS } from './tours';

describe('texts of the guided tours', () => {
  it('gives every page a tour whose steps all have something to point at', () => {
    for (const [page, steps] of Object.entries(TOURS)) {
      expect(steps.length, page).toBeGreaterThan(0);
      for (const s of steps) {
        expect(Boolean(s.target ?? s.selector), `${page} ${s.title}`).toBe(true);
        expect(s.body.trim().length, `${page} ${s.title}`).toBeGreaterThan(0);
        if (s.selector) expect(() => document.querySelector(s.selector ?? '')).not.toThrow();
      }
    }
  });

  it('keeps to plain Thai without middle dots or program words', () => {
    const text = JSON.stringify(Object.values(TOURS).map((t) => t.map((s) => [s.title, s.body])));
    expect(text).not.toMatch(/·|null|undefined|API|JSON/);
  });
});
