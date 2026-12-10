import { describe, expect, it } from 'vitest';
import { WalkDetector, type MotionSample } from './walkDetector';

const G = 9.81;
const HZ = 60;

/** Phone held in front while walking: vertical bounce at `stepHz` steps/s with amplitude `amp` m/s² + noise. */
function walk(fromMs: number, seconds: number, stepHz = 1.8, amp = 3, noise = 0.3, seed = 1): MotionSample[] {
  let r = seed;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * noise;
  const out: MotionSample[] = [];
  for (let i = 0; i < seconds * HZ; i++) {
    const t = fromMs + (i * 1000) / HZ;
    const bounce = amp * Math.sin((2 * Math.PI * stepHz * t) / 1000);
    out.push({ t, x: rnd(), y: G + bounce + rnd(), z: rnd() });
  }
  return out;
}

function still(fromMs: number, seconds: number, noise = 0.25, seed = 7) {
  return walk(fromMs, seconds, 1, 0, noise, seed);
}

const feed = (d: WalkDetector, s: MotionSample[]) => s.map((x) => d.push(x));

describe('WalkDetector', () => {
  it('detects walking within a few steps', () => {
    const d = new WalkDetector();
    const states = feed(d, walk(0, 5));
    expect(d.walking).toBe(true);
    // not instantly: needs a few rhythmic steps first (< 3 s at 1.8 steps/s)
    const first = states.indexOf(true);
    expect(first).toBeGreaterThan(HZ * 1);
    expect(first).toBeLessThan(HZ * 3.5);
  });

  it('still detects walking with a double bounce per step (heel + toe)', () => {
    const d = new WalkDetector();
    const s = walk(0, 6, 1.7, 3).map((x) => {
      const ph = (2 * Math.PI * 1.7 * x.t) / 1000;
      return { ...x, y: G + 3 * Math.max(0, Math.sin(ph)) + 2.6 * Math.max(0, Math.sin(ph - 1.3)) };
    });
    expect(feed(d, s).some(Boolean)).toBe(true);
  });

  it('stays still while the phone is held still (sensor noise)', () => {
    const d = new WalkDetector();
    expect(feed(d, still(0, 20)).some(Boolean)).toBe(false);
  });

  it('ignores slow swaying / turning in place (low amplitude)', () => {
    const d = new WalkDetector();
    expect(feed(d, walk(0, 10, 0.6, 1.2)).some(Boolean)).toBe(false);
  });

  it('ignores sporadic taps (single spikes far apart)', () => {
    const d = new WalkDetector();
    const s = still(0, 20);
    for (let i = 0; i < s.length; i += HZ * 2) s[i] = { ...s[i], y: s[i].y + 6 }; // a hard tap every 2 s
    expect(feed(d, s).some(Boolean)).toBe(false);
  });

  it('ignores a short burst of shaking (too fast to be steps)', () => {
    const d = new WalkDetector();
    expect(feed(d, walk(0, 3, 8, 4)).some(Boolean)).toBe(false);
  });

  it('stops "walking" after standing still', () => {
    const d = new WalkDetector();
    feed(d, walk(0, 5));
    expect(d.walking).toBe(true);
    feed(d, still(5000, 4));
    expect(d.walking).toBe(false);
  });

  it('tick() ends walking when the sensor goes quiet', () => {
    const d = new WalkDetector();
    feed(d, walk(0, 5));
    expect(d.tick(5000 + 1000)).toBe(true);
    expect(d.tick(5000 + 4000)).toBe(false);
  });

  it('thresholds are configurable', () => {
    const d = new WalkDetector({ peak: 5 });
    expect(feed(d, walk(0, 6)).some(Boolean)).toBe(false);
  });
});
