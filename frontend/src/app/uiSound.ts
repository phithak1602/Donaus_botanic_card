// Sound on every button (owner, 2026-12-08: "sound on every press and effects, make it feel like a game"). One
// listener for the whole app instead of a call in every button:
//   • a tap on a button / link / option / switch plays "click" (or the sound named by data-sfx on it or an
//     ancestor: data-sfx="nav" for the tab bar, "open" / "close" for popups, "none" for silence);
//   • nothing inside a mini game (data-sfx="none" on GameHost: the games play their own sounds);
//   • the first tap also wakes Web Audio up (iOS keeps it muted until a gesture).
// Sound follows the player's setting (prefs.sound, off by default: docs/05); the pages call playSound() for the
// moments (countdown, results, a new card, GP…).
import { playSound, unlockAudio, type SoundName } from '@/games/_shared/sound';

const TAPPABLE = 'button, a[href], [role="button"], [role="option"], [role="tab"], [role="switch"], [role="menuitem"], input[type="checkbox"], input[type="radio"], summary, label[for]';

const NAMES: ReadonlySet<string> = new Set<SoundName>(['click', 'nav', 'open', 'close', 'toggle', 'coin', 'card', 'success', 'error', 'count', 'go', 'fanfare', 'lose', 'scan', 'hit', 'star', 'tap', 'good', 'bad', 'level', 'timeup', 'win']);

/** The sound for a tap on `target`, or null (not a control, disabled, inside a game, data-sfx="none"). */
export function soundForTap(target: EventTarget | null, path = typeof location === 'undefined' ? '' : location.pathname): SoundName | null {
  if (!(target instanceof Element)) return null;
  if (/^\/admin(\/|$)/.test(path)) return null;
  const el = target.closest(TAPPABLE);
  if (!el) return null;
  if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return null;
  const named = el.closest('[data-sfx]')?.getAttribute('data-sfx');
  if (named === 'none') return null;
  if (named && NAMES.has(named)) return named as SoundName;
  if (el.matches('[role="switch"], input[type="checkbox"], input[type="radio"], [aria-pressed]')) return 'toggle';
  return 'click';
}

let installed = false;

/** Installs the listeners once (App). */
export function installUiSounds() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('pointerdown', unlockAudio, { capture: true, passive: true });
  document.addEventListener(
    'click',
    (e) => {
      const name = soundForTap(e.target);
      if (name) playSound(name);
    },
    { capture: true, passive: true },
  );
}
