// Long press on the player pages (owner, 2026-12-08: "a long press opens 'view / save the picture' or 'copy the
// text', fix it, the biggest problem"). base.css turns off the iOS callout and text selection; this stops what CSS
// cannot: the context menu of a long press on Android (Save image, Open in new tab…) and of a right click.
// Typing fields keep theirs (paste), and staff pages (body.staff: admin, shop) keep the browser default.

/** Whether the context menu of `target` is let through. */
export function keepsContextMenu(target: EventTarget | null): boolean {
  if (typeof document !== 'undefined' && document.body.classList.contains('staff')) return true;
  if (!(target instanceof Element)) return false;
  return !!target.closest('input, textarea, [contenteditable="true"], .selectable');
}

let installed = false;

/** Installs the listeners once (App). */
export function installNoLongPress() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('contextmenu', (e) => {
    if (!keepsContextMenu(e.target)) e.preventDefault();
  });
  // a picture dragged out of the page (desktop, some Android browsers)
  document.addEventListener('dragstart', (e) => {
    if (e.target instanceof HTMLImageElement && !keepsContextMenu(e.target)) e.preventDefault();
  });
}
