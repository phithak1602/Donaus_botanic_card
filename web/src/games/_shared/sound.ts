// Game sounds through Web Audio. OFF by default (docs/05, prefs.sound): nothing is created or played until the player
// switches sound on (Permissions / GamePause). Sound files (`<assetsBase>/sounds/<name>.mp3`) do not exist yet
// (ASSETS-STATUS.md): a missing or broken file falls back to a short synthesized tone, and any audio failure is silent.
// Owner, 2026-12-08: sound on every button and for the game's moments (app/uiSound.ts plays the UI ones): the
// synthesized set below covers both (pops, swooshes, coins, sparkles, fanfares) until real files are added.
import { getPrefs } from '@/app/prefs';
import { runtimeConfig } from '@/app/config';

/** game sounds (the mini games) */
export type GameSoundName = 'tap' | 'good' | 'bad' | 'level' | 'timeup' | 'win';
/** app sounds: buttons, popups, rewards and the big moments */
export type UiSoundName = 'click' | 'nav' | 'open' | 'close' | 'toggle' | 'coin' | 'card' | 'success' | 'error' | 'count' | 'go' | 'fanfare' | 'lose' | 'scan' | 'hit' | 'star';
export type SoundName = GameSoundName | UiSoundName;

/** One beep: frequency (Hz), start offset and length (s), oscillator type, peak gain (0–1); `to` = slide to this
 *  frequency over the beep; `noise` = a burst of filtered noise instead of a tone (f = filter centre). */
export interface Tone {
  f: number;
  at: number;
  dur: number;
  type?: OscillatorType;
  gain?: number;
  to?: number;
  noise?: boolean;
}

const arp = (fs: number[], step: number, dur: number, type: OscillatorType, gain: number): Tone[] => fs.map((f, i) => ({ f, at: i * step, dur, type, gain }));

/** Synthesized stand-ins used until real files are added (kept short and quiet). */
export const TONES: Record<SoundName, Tone[]> = {
  tap: [{ f: 660, at: 0, dur: 0.05, type: 'triangle', gain: 0.12 }],
  good: [
    { f: 784, at: 0, dur: 0.08, type: 'triangle', gain: 0.16 },
    { f: 1047, at: 0.08, dur: 0.12, type: 'triangle', gain: 0.16 },
  ],
  bad: [{ f: 196, at: 0, dur: 0.18, type: 'square', gain: 0.08 }],
  level: [
    { f: 523, at: 0, dur: 0.09, type: 'triangle', gain: 0.15 },
    { f: 659, at: 0.09, dur: 0.09, type: 'triangle', gain: 0.15 },
    { f: 784, at: 0.18, dur: 0.16, type: 'triangle', gain: 0.15 },
  ],
  timeup: [
    { f: 440, at: 0, dur: 0.15, type: 'sine', gain: 0.18 },
    { f: 330, at: 0.18, dur: 0.25, type: 'sine', gain: 0.18 },
  ],
  win: [
    { f: 523, at: 0, dur: 0.1, type: 'triangle', gain: 0.15 },
    { f: 784, at: 0.1, dur: 0.1, type: 'triangle', gain: 0.15 },
    { f: 1047, at: 0.2, dur: 0.25, type: 'triangle', gain: 0.15 },
  ],
  // ── app sounds ──
  // a bubbly pop
  click: [
    { f: 420, to: 900, at: 0, dur: 0.07, type: 'sine', gain: 0.16 },
    { f: 3000, at: 0, dur: 0.02, noise: true, gain: 0.04 },
  ],
  // two quick notes (tab bar, page links)
  nav: [
    { f: 660, at: 0, dur: 0.06, type: 'triangle', gain: 0.12 },
    { f: 990, at: 0.05, dur: 0.09, type: 'triangle', gain: 0.12 },
  ],
  // swoosh up (a popup opens)
  open: [
    { f: 300, to: 1100, at: 0, dur: 0.16, type: 'triangle', gain: 0.12 },
    { f: 1800, at: 0, dur: 0.14, noise: true, gain: 0.05 },
  ],
  // swoosh down (closes)
  close: [
    { f: 900, to: 280, at: 0, dur: 0.13, type: 'triangle', gain: 0.11 },
    { f: 1200, at: 0, dur: 0.1, noise: true, gain: 0.04 },
  ],
  toggle: [
    { f: 880, at: 0, dur: 0.05, type: 'square', gain: 0.05 },
    { f: 1320, at: 0.05, dur: 0.06, type: 'square', gain: 0.05 },
  ],
  // GP: the bright two-note coin
  coin: [
    { f: 988, at: 0, dur: 0.07, type: 'square', gain: 0.06 },
    { f: 1319, at: 0.07, dur: 0.3, type: 'square', gain: 0.06 },
  ],
  // a new card: sparkle up + shimmer
  card: [...arp([1047, 1319, 1568, 2093, 2637], 0.06, 0.18, 'sine', 0.12), { f: 6000, at: 0.05, dur: 0.4, noise: true, gain: 0.03 }],
  // checked in, redeemed, paid: bright major chord
  success: [...arp([523, 659, 784], 0.07, 0.14, 'triangle', 0.14), { f: 1047, at: 0.21, dur: 0.3, type: 'triangle', gain: 0.15 }],
  // something went wrong: two low notes
  error: [
    { f: 247, at: 0, dur: 0.12, type: 'square', gain: 0.06 },
    { f: 175, at: 0.13, dur: 0.22, type: 'square', gain: 0.06 },
  ],
  // 3, 2, 1 … go!
  count: [{ f: 784, at: 0, dur: 0.12, type: 'square', gain: 0.07 }],
  go: [
    { f: 1047, at: 0, dur: 0.1, type: 'square', gain: 0.07 },
    { f: 1568, at: 0.08, dur: 0.32, type: 'square', gain: 0.07 },
    { f: 400, to: 1600, at: 0, dur: 0.25, type: 'triangle', gain: 0.08 },
  ],
  // the big moments (station passed, run complete, duel won)
  fanfare: [
    ...arp([523, 659, 784], 0.1, 0.12, 'square', 0.06),
    { f: 1047, at: 0.3, dur: 0.18, type: 'square', gain: 0.07 },
    { f: 784, at: 0.48, dur: 0.1, type: 'square', gain: 0.06 },
    { f: 1047, at: 0.58, dur: 0.5, type: 'square', gain: 0.07 },
    { f: 523, at: 0.58, dur: 0.5, type: 'triangle', gain: 0.1 },
    { f: 7000, at: 0.58, dur: 0.5, noise: true, gain: 0.025 },
  ],
  // sad trombone, short
  lose: [
    { f: 392, at: 0, dur: 0.18, type: 'triangle', gain: 0.13 },
    { f: 370, at: 0.2, dur: 0.18, type: 'triangle', gain: 0.13 },
    { f: 349, at: 0.4, dur: 0.18, type: 'triangle', gain: 0.13 },
    { f: 330, to: 300, at: 0.6, dur: 0.45, type: 'triangle', gain: 0.13 },
  ],
  // QR read
  scan: [
    { f: 1568, at: 0, dur: 0.06, type: 'square', gain: 0.06 },
    { f: 2093, at: 0.08, dur: 0.1, type: 'square', gain: 0.06 },
  ],
  // a duel blow: thump + crack
  hit: [
    { f: 160, to: 50, at: 0, dur: 0.18, type: 'sine', gain: 0.3 },
    { f: 900, at: 0, dur: 0.12, noise: true, gain: 0.12 },
  ],
  star: [
    { f: 1568, to: 2349, at: 0, dur: 0.12, type: 'sine', gain: 0.12 },
    { f: 3136, at: 0.1, dur: 0.16, type: 'sine', gain: 0.08 },
  ],
};

/** The player's setting (off unless they turned it on). */
export const soundEnabled = () => getPrefs().sound === true;

type Ctx = AudioContext;
let ctx: Ctx | null = null;
const buffers = new Map<string, Promise<AudioBuffer | null>>();
/** files that finished loading (null = no file: the synthesized tone plays) */
const loaded = new Map<string, AudioBuffer | null>();

function audioContext(): Ctx | null {
  if (ctx) return ctx;
  const C: typeof AudioContext | undefined =
    typeof window === 'undefined' ? undefined : window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!C) return null;
  try {
    ctx = new C();
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Call from a tap (iOS keeps Web Audio muted until a user gesture resumes it). No-op while sound is off. */
export function unlockAudio() {
  if (!soundEnabled()) return;
  const c = audioContext();
  if (c && c.state === 'suspended') void c.resume().catch(() => undefined);
}

function loadBuffer(c: Ctx, name: string): Promise<AudioBuffer | null> {
  let p = buffers.get(name);
  if (!p) {
    const url = `${runtimeConfig().assetsBase.replace(/\/$/, '')}/sounds/${name}.mp3`;
    p = fetch(url)
      .then((r) => (r.ok && !(r.headers.get('content-type') ?? '').includes('text/html') ? r.arrayBuffer() : null))
      .then((b) => (b ? c.decodeAudioData(b) : null))
      .catch(() => null)
      .then((buf) => {
        loaded.set(name, buf);
        return buf;
      });
    buffers.set(name, p);
  }
  return p;
}

let noiseBuf: AudioBuffer | null = null;
/** half a second of white noise, made once */
function noise(c: Ctx): AudioBuffer | null {
  if (noiseBuf) return noiseBuf;
  if (typeof c.createBuffer !== 'function') return null;
  const b = c.createBuffer(1, Math.floor(c.sampleRate * 0.5), c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  noiseBuf = b;
  return b;
}

function playTones(c: Ctx, tones: Tone[]) {
  const t0 = c.currentTime + 0.01;
  for (const tn of tones) {
    const start = t0 + tn.at;
    const g = c.createGain();
    const peak = tn.gain ?? 0.15;
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(peak, start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, start + tn.dur);
    if (tn.noise) {
      const buf = noise(c);
      if (!buf || typeof c.createBiquadFilter !== 'function') continue;
      const src = c.createBufferSource();
      src.buffer = buf;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = tn.f;
      f.Q.value = 0.8;
      src.connect(f).connect(g).connect(c.destination);
      src.start(start);
      src.stop(start + tn.dur + 0.02);
      continue;
    }
    const o = c.createOscillator();
    o.type = tn.type ?? 'sine';
    o.frequency.setValueAtTime(tn.f, start);
    if (tn.to) o.frequency.exponentialRampToValueAtTime(tn.to, start + tn.dur);
    o.connect(g).connect(c.destination);
    o.start(start);
    o.stop(start + tn.dur + 0.02);
  }
}

/**
 * Plays a game sound if the player turned sound on. Returns false when nothing was played (sound off, no Web Audio).
 * Never throws.
 */
export function playSound(name: SoundName): boolean {
  if (!soundEnabled()) return false;
  const c = audioContext();
  if (!c) return false;
  try {
    if (c.state === 'suspended') void c.resume().catch(() => undefined);
    // a button sound must not wait for the network: the file plays once it is loaded (looked up the first time a
    // sound is asked for), the synthesized tone until then and when there is no file
    void loadBuffer(c, name);
    const buf = loaded.get(name);
    if (buf) {
      const src = c.createBufferSource();
      src.buffer = buf;
      src.connect(c.destination);
      src.start();
    } else playTones(c, TONES[name]);
    return true;
  } catch {
    return false;
  }
}

/** Tests only. */
export function __resetSound() {
  ctx = null;
  noiseBuf = null;
  loaded.clear();
  buffers.clear();
}
