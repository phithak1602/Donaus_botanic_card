import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { savePrefs } from '@/app/prefs';
import { __resetSound, playSound, soundEnabled, TONES, unlockAudio } from './sound';

class FakeParam {
  value = 0;
  setValueAtTime() {}
  exponentialRampToValueAtTime() {}
}
class FakeNode {
  connect(n: unknown) {
    return n;
  }
  start() {}
  stop() {}
}
const created: FakeCtx[] = [];
class FakeCtx {
  state = 'running';
  currentTime = 0;
  destination = new FakeNode();
  oscillators = 0;
  constructor() {
    created.push(this);
  }
  resume() {
    return Promise.resolve();
  }
  createOscillator() {
    this.oscillators++;
    return Object.assign(new FakeNode(), { type: 'sine', frequency: new FakeParam() });
  }
  createGain() {
    return Object.assign(new FakeNode(), { gain: new FakeParam() });
  }
  createBufferSource() {
    return Object.assign(new FakeNode(), { buffer: null });
  }
  decodeAudioData() {
    return Promise.reject(new Error('no'));
  }
}

describe('sound', () => {
  beforeEach(() => {
    localStorage.clear();
    created.length = 0;
    __resetSound();
    vi.stubGlobal('AudioContext', FakeCtx);
    // no sound files yet: every fetch is a 404
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is off by default and creates no AudioContext', () => {
    expect(soundEnabled()).toBe(false);
    expect(playSound('good')).toBe(false);
    unlockAudio();
    expect(created).toHaveLength(0);
  });

  it('plays once the player turns sound on (synth tone when the file is missing)', async () => {
    savePrefs({ sound: true });
    expect(playSound('good')).toBe(true);
    expect(created).toHaveLength(1);
    await vi.waitFor(() => expect(created[0].oscillators).toBe(TONES.good.length));
  });

  it('stops again when the player turns it off', () => {
    savePrefs({ sound: true });
    savePrefs({ sound: false });
    expect(playSound('tap')).toBe(false);
  });

  it('never throws without Web Audio', () => {
    vi.stubGlobal('AudioContext', undefined);
    savePrefs({ sound: true });
    expect(() => playSound('bad')).not.toThrow();
    expect(playSound('bad')).toBe(false);
  });
});
