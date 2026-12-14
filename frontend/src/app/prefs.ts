// Accessibility and comfort settings (Settings/Profile). Stored in localStorage, mirrored to users.prefs.
export interface Prefs {
  text_size: 'md' | 'lg' | 'xl';
  high_contrast: boolean;
  reduce_motion: boolean;
  sun_mode: boolean;
  family_mode: boolean;
  sound: boolean;
  vibration: boolean;
}

export const DEFAULT_PREFS: Prefs = {
  text_size: 'md',
  high_contrast: false,
  reduce_motion: false,
  sun_mode: false,
  family_mode: false,
  sound: false, // sound is off by default (docs/05)
  vibration: true,
};

const KEY = 'bcq.prefs';

export function getPrefs(): Prefs {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(p: Partial<Prefs>): Prefs {
  const next = { ...getPrefs(), ...p };
  localStorage.setItem(KEY, JSON.stringify(next));
  applyPrefs(next);
  return next;
}

export function applyPrefs(p: Prefs = getPrefs()) {
  const c = document.documentElement.classList;
  c.toggle('text-lg', p.text_size === 'lg' || p.family_mode);
  c.toggle('text-xl', p.text_size === 'xl');
  c.toggle('high-contrast', p.high_contrast);
  c.toggle('reduce-motion', p.reduce_motion);
  c.toggle('sun-mode', p.sun_mode);
}

export const reducedMotion = () =>
  getPrefs().reduce_motion || (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);

export function vibrate(pattern: number | number[]) {
  if (!getPrefs().vibration) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* not supported (iOS) */
  }
}
