import { afterEach, describe, expect, it } from 'vitest';
import { INTRO_SEEN_KEY, introSeen, markIntroSeen, shouldShowIntro, stalled } from './intro';

const gate = { fixture: false, visual: false, online: true, seen: false, canPlayMp4: true, automated: false };

describe('shouldShowIntro', () => {
  it('shows the opening video on the first visit of a device that is online', () => {
    expect(shouldShowIntro(gate)).toBe(true);
  });

  it('does not show it again once it was watched or skipped', () => {
    expect(shouldShowIntro({ ...gate, seen: true })).toBe(false);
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

describe('seen flag', () => {
  afterEach(() => localStorage.clear());

  it('is remembered on this device', () => {
    expect(introSeen()).toBe(false);
    markIntroSeen();
    expect(localStorage.getItem(INTRO_SEEN_KEY)).toBe('1');
    expect(introSeen()).toBe(true);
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
