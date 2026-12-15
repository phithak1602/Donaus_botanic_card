import { describe, expect, it } from 'vitest';
import { shouldShowIntro, stalled } from './intro';

const gate = { fixture: false, visual: false, online: true, canPlayMp4: true, automated: false };

describe('shouldShowIntro', () => {
  it('shows the opening video after the permissions on a device that is online', () => {
    expect(shouldShowIntro(gate)).toBe(true);
  });

  it('opens the game at once when offline, because the video is not stored for offline use', () => {
    expect(shouldShowIntro({ ...gate, online: false })).toBe(false);
  });

  it('stays out of the design sample and the screenshot tests', () => {
    expect(shouldShowIntro({ ...gate, fixture: true })).toBe(false);
    expect(shouldShowIntro({ ...gate, visual: true })).toBe(false);
  });

  it('stays out of browsers driven by test automation', () => {
    expect(shouldShowIntro({ ...gate, automated: true })).toBe(false);
  });

  it('opens the game at once on a browser that cannot play mp4', () => {
    expect(shouldShowIntro({ ...gate, canPlayMp4: false })).toBe(false);
  });
});

describe('stalled', () => {
  it('counts a video whose clock has not moved past the limit as stuck', () => {
    expect(stalled(10_000, 1_000, 8_000, false)).toBe(true);
    expect(stalled(8_000, 1_000, 8_000, false)).toBe(false);
  });

  it('never counts a hidden page as stuck', () => {
    expect(stalled(60_000, 0, 8_000, true)).toBe(false);
  });
});
