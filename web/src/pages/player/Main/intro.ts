export const INTRO_SEEN_KEY = 'bcq.introSeen';

export interface IntroGate {
  fixture: boolean;
  visual: boolean;
  online: boolean;
  seen: boolean;
  canPlayMp4: boolean;
  automated: boolean;
}

export function shouldShowIntro(g: IntroGate): boolean {
  return !g.fixture && !g.visual && !g.automated && g.online && !g.seen && g.canPlayMp4;
}

export function introSeen(): boolean {
  try {
    return localStorage.getItem(INTRO_SEEN_KEY) === '1';
  } catch {
    return true;
  }
}

export function markIntroSeen(): void {
  try {
    localStorage.setItem(INTRO_SEEN_KEY, '1');
  } catch {
    return;
  }
}

export function canPlayMp4(): boolean {
  if (typeof document === 'undefined') return false;
  const probe = document.createElement('video');
  return (
    probe.canPlayType('video/mp4; codecs="avc1.4D401F, mp4a.40.2"') !== '' || probe.canPlayType('video/mp4') !== ''
  );
}

export function stalled(now: number, lastMoveAt: number, limitMs: number, hidden: boolean): boolean {
  return !hidden && now - lastMoveAt > limitMs;
}
