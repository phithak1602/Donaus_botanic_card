import { describe, expect, it } from 'vitest';
import { TONES } from '@/games/_shared/sound';
import { soundForTap } from './uiSound';

function dom(html: string) {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.replaceChildren(root);
  return (sel: string) => root.querySelector(sel)!;
}

describe('button sounds', () => {
  it('plays "click" for buttons and links, also when the tap lands on their icon', () => {
    const q = dom('<button id="b"><svg><path id="p"/></svg>Go</button><a id="a" href="/x">x</a><p id="t">text</p>');
    expect(soundForTap(q('#b'))).toBe('click');
    expect(soundForTap(q('#p'))).toBe('click');
    expect(soundForTap(q('#a'))).toBe('click');
    expect(soundForTap(q('#t'))).toBeNull();
  });

  it('follows data-sfx on the control or an ancestor, and stays silent inside the games', () => {
    const q = dom('<nav data-sfx="nav"><a id="tab" href="/map">map</a></nav><button id="x" data-sfx="close">x</button><div data-sfx="none"><button id="g">game</button></div><button id="bogus" data-sfx="nope">?</button>');
    expect(soundForTap(q('#tab'))).toBe('nav');
    expect(soundForTap(q('#x'))).toBe('close');
    expect(soundForTap(q('#g'))).toBeNull();
    expect(soundForTap(q('#bogus'))).toBe('click');
  });

  it('the back office is silent', () => {
    const q = dom('<button id="b">save</button><a id="a" href="/admin/finance">finance</a>');
    expect(soundForTap(q('#b'), '/admin/finance')).toBeNull();
    expect(soundForTap(q('#a'), '/admin')).toBeNull();
    expect(soundForTap(q('#b'), '/administrator')).toBe('click');
    expect(soundForTap(q('#b'), '/map')).toBe('click');
  });

  it('switches get "toggle"; disabled controls are silent', () => {
    const q = dom('<button id="s" aria-pressed="true">s</button><input id="c" type="checkbox"><button id="d" disabled>d</button><button id="ad" aria-disabled="true">d</button>');
    expect(soundForTap(q('#s'))).toBe('toggle');
    expect(soundForTap(q('#c'))).toBe('toggle');
    expect(soundForTap(q('#d'))).toBeNull();
    expect(soundForTap(q('#ad'))).toBeNull();
  });

  it('every sound has a synthesized stand-in', () => {
    for (const [name, tones] of Object.entries(TONES)) {
      expect(tones.length, name).toBeGreaterThan(0);
      for (const tn of tones) expect(tn.f > 0 && tn.dur > 0 && (tn.to ?? 1) > 0, name).toBe(true);
    }
  });
});
