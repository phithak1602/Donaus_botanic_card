// Pausable countdown based on performance.now() (does not drift when the tab is throttled).
import { useEffect, useRef, useState } from 'react';

export class Countdown {
  private startedAt = 0;
  private usedMs = 0;
  private running = false;
  constructor(public totalMs: number) {}
  start() {
    if (this.running) return;
    this.running = true;
    this.startedAt = performance.now();
  }
  pause() {
    if (!this.running) return;
    this.usedMs += performance.now() - this.startedAt;
    this.running = false;
  }
  elapsedMs() {
    return this.usedMs + (this.running ? performance.now() - this.startedAt : 0);
  }
  leftMs() {
    return Math.max(0, this.totalMs - this.elapsedMs());
  }
  get isRunning() {
    return this.running;
  }
}

/**
 * React hook: seconds left, ticking ~4×/s while `running`. Calls onDone once when it reaches 0.
 * frozenAt (visual tests) shows a fixed value and never ticks.
 */
export function useCountdown(totalSec: number, running: boolean, onDone: () => void, frozenAt?: number) {
  const cd = useRef<Countdown>(null as unknown as Countdown);
  if (!cd.current) cd.current = new Countdown(totalSec * 1000);
  const [left, setLeft] = useState(frozenAt ?? totalSec);
  const done = useRef(false);
  const cb = useRef(onDone);
  cb.current = onDone;
  useEffect(() => {
    if (frozenAt != null) return;
    if (!running) {
      cd.current.pause();
      return;
    }
    cd.current.start();
    const iv = setInterval(() => {
      const s = cd.current.leftMs() / 1000;
      setLeft(s);
      if (s <= 0 && !done.current) {
        done.current = true;
        cd.current.pause();
        cb.current();
      }
    }, 250);
    return () => clearInterval(iv);
  }, [running, frozenAt]);
  return { left, elapsedMs: () => cd.current.elapsedMs(), countdown: cd.current };
}
