import { afterEach, describe, expect, it } from 'vitest';
import { installNoLongPress, keepsContextMenu } from './noLongPress';

describe('long press / context menu (owner, 2026-12-08)', () => {
  afterEach(() => {
    document.body.className = '';
    document.body.innerHTML = '';
  });

  it('stops the menu on pictures, text and buttons of the player pages', () => {
    document.body.innerHTML = '<div><img id="i"><p id="p">text</p><a id="a" href="/x">link</a><input id="in"><textarea id="ta"></textarea><span class="selectable"><b id="s">code</b></span></div>';
    expect(keepsContextMenu(document.getElementById('i'))).toBe(false);
    expect(keepsContextMenu(document.getElementById('p'))).toBe(false);
    expect(keepsContextMenu(document.getElementById('a'))).toBe(false);
    expect(keepsContextMenu(document.getElementById('in'))).toBe(true);
    expect(keepsContextMenu(document.getElementById('ta'))).toBe(true);
    expect(keepsContextMenu(document.getElementById('s'))).toBe(true);
  });

  it('staff pages keep the browser default', () => {
    document.body.className = 'staff';
    document.body.innerHTML = '<img id="i">';
    expect(keepsContextMenu(document.getElementById('i'))).toBe(true);
  });

  it('the installed listener cancels the event', () => {
    installNoLongPress();
    document.body.innerHTML = '<img id="i"><input id="in">';
    const img = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    document.getElementById('i')!.dispatchEvent(img);
    expect(img.defaultPrevented).toBe(true);
    const field = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    document.getElementById('in')!.dispatchEvent(field);
    expect(field.defaultPrevented).toBe(false);
  });
});
