// Light vibration on score (respects the player's setting), sound is off unless the player turns it on.
import { vibrate, getPrefs } from '@/app/prefs';

export const hapticTap = () => vibrate(12);
export const hapticGood = () => vibrate([18, 40, 18]);
export const hapticBad = () => vibrate(60);
export const soundOn = () => getPrefs().sound;
