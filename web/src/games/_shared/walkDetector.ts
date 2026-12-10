// Walking detection (docs/05: "ตรวจจับการเดินด้วย DeviceMotion (ความเร่งเป็นจังหวะต่อเนื่อง) → หยุดเกมอัตโนมัติ
// (GamePauseWalk)"). Steps = peaks of the acceleration magnitude around its running mean; "walking" = several
// steps in a row at a walking rhythm. Thresholds are tolerant on purpose (tapping, turning in place or a shaky hand
// must not pause the game). Without motion sensors it simply never reports walking.
import { useEffect, useState } from 'react';

export interface MotionSample {
  /** ms (performance.now() or event timeStamp) */
  t: number;
  x: number;
  y: number;
  z: number;
}

export interface WalkOptions {
  /** peak height above the running mean, m/s² (hand-held walking ≈ 2–5) */
  peak: number;
  /** step-to-step time, ms */
  minStepMs: number;
  maxStepMs: number;
  /** consecutive rhythmic steps needed to say "walking" */
  steps: number;
  /** no step for this long → not walking any more, ms */
  stopAfterMs: number;
  /** smoothing of the running mean (gravity), 0–1 per sample */
  meanK: number;
}

export const WALK_DEFAULTS: WalkOptions = { peak: 1.8, minStepMs: 280, maxStepMs: 1100, steps: 4, stopAfterMs: 2500, meanK: 0.05 };

/** Pure detector: push samples, read `walking`. */
export class WalkDetector {
  private o: WalkOptions;
  private mean: number | null = null;
  private above = false;
  private peakVal = 0;
  private peakT = 0;
  private lastStep = -Infinity;
  private run = 0;
  private extra = 0;
  walking = false;

  constructor(opts: Partial<WalkOptions> = {}) {
    this.o = { ...WALK_DEFAULTS, ...opts };
  }

  reset() {
    this.mean = null;
    this.above = false;
    this.lastStep = -Infinity;
    this.run = 0;
    this.extra = 0;
    this.walking = false;
  }

  /** Returns the walking state after this sample. */
  push(s: MotionSample): boolean {
    const m = Math.hypot(s.x, s.y, s.z);
    if (!Number.isFinite(m)) return this.tick(s.t);
    if (this.mean == null) this.mean = m;
    const d = m - this.mean;
    this.mean += (m - this.mean) * this.o.meanK;

    // a peak = the highest point of a stretch above the threshold
    if (d > this.o.peak) {
      if (!this.above || d > this.peakVal) {
        this.peakVal = d;
        this.peakT = s.t;
      }
      this.above = true;
    } else if (this.above && d < this.o.peak * 0.5) {
      this.above = false;
      this.step(this.peakT);
    }

    return this.tick(s.t);
  }

  /** Time passes without a sample (sensor quiet): ends "walking" after stopAfterMs without a step. */
  tick(t: number): boolean {
    if (this.walking && t - this.lastStep > this.o.stopAfterMs) {
      this.walking = false;
      this.run = 0;
    }
    return this.walking;
  }

  private step(t: number) {
    const gap = t - this.lastStep;
    if (gap < this.o.minStepMs) {
      // one extra peak per step is a double bounce (heel + toe); more = shaking, not walking
      if (++this.extra > 1) this.run = 0;
      return;
    }
    this.run = gap <= this.o.maxStepMs ? this.run + 1 : 1;
    this.extra = 0;
    this.lastStep = t;
    if (this.run >= this.o.steps) this.walking = true;
  }
}

/** True when the device can tell (DeviceMotionEvent exists; it may still never fire on desktop). */
export const hasMotionSensor = () => typeof window !== 'undefined' && typeof window.DeviceMotionEvent !== 'undefined';

/**
 * Listens to devicemotion and calls onChange(walking) when the state flips. Returns stop(). No sensor → no-op.
 * (iOS motion permission is asked on Permissions / by the AR game's tap, see gyro.requestGyro.)
 */
export function startWalkDetector(onChange: (walking: boolean) => void, opts: Partial<WalkOptions> = {}): () => void {
  if (!hasMotionSensor()) return () => undefined;
  const det = new WalkDetector(opts);
  let state = false;
  const flip = (w: boolean) => {
    if (w !== state) {
      state = w;
      onChange(w);
    }
  };
  const onMotion = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity ?? e.acceleration;
    if (!a || a.x == null || a.y == null || a.z == null) return;
    flip(det.push({ t: performance.now(), x: a.x, y: a.y, z: a.z }));
  };
  // when the player stands still the events keep coming; this only covers sensors that stop firing
  const iv = setInterval(() => flip(det.tick(performance.now())), 1000);
  window.addEventListener('devicemotion', onMotion);
  return () => {
    clearInterval(iv);
    window.removeEventListener('devicemotion', onMotion);
  };
}

/** React: walking state while `enabled` (false when disabled or without sensors). */
export function useWalking(enabled: boolean, opts?: Partial<WalkOptions>): boolean {
  const [walking, setWalking] = useState(false);
  useEffect(() => {
    if (!enabled) {
      setWalking(false);
      return;
    }
    return startWalkDetector(setWalking, opts);
  }, [enabled]);
  return enabled && walking;
}
