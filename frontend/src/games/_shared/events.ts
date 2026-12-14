// Compact event digest sent with every result (for plausibility checks on the server, not a replay).
import type { CompactEventLog } from '@bcq/shared';

export class EventDigest {
  private taps: number[] = [];
  private counts: Record<string, number> = {};
  tap() {
    this.taps.push(performance.now());
  }
  add(k: string, n = 1) {
    this.counts[k] = (this.counts[k] ?? 0) + n;
  }
  digest(): CompactEventLog {
    let maxTps = 0;
    for (let i = 0, j = 0; i < this.taps.length; i++) {
      while (this.taps[i] - this.taps[j] > 1000) j++;
      maxTps = Math.max(maxTps, i - j + 1);
    }
    return { taps: this.taps.length, maxTapsPerSecond: maxTps, ...this.counts };
  }
}
