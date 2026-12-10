// One rear camera for the whole app, kept open a short while after its last user (owner, 2026-12-08: "every QR scan
// asks for the camera again, ask once"). Browsers ask again whenever a page opens the camera after it was closed
// (iPhone Safari with the site's camera set to "Ask", Chrome on a site with an untrusted HTTPS certificate), so the
// stream is not closed at once: the Scanner, the AR games and the Permissions page share it, and it stays open
// HOLD_MS after the last of them lets go (walk to the next station, scan, play the AR game: no new prompt).
// It is closed for real when the time is up or the app goes to the background (privacy, battery).
export const HOLD_MS = 3 * 60_000;

interface Held {
  stream: MediaStream;
  users: number;
  timer: ReturnType<typeof setTimeout> | undefined;
}

let held: Held | null = null;
let pending: Promise<MediaStream> | null = null;

const isLive = (s: MediaStream) => s.getVideoTracks().some((t) => t.readyState === 'live');

function drop() {
  if (!held) return;
  if (held.timer) clearTimeout(held.timer);
  held.stream.getTracks().forEach((t) => t.stop());
  held = null;
}

function idle(h: Held, keepMs: number) {
  // the torch goes off with the page that turned it on
  for (const t of h.stream.getVideoTracks()) {
    if ((t.getSettings?.() as { torch?: boolean } | undefined)?.torch) t.applyConstraints({ advanced: [{ torch: false } as MediaTrackConstraintSet] }).catch(() => undefined);
  }
  if (h.timer) clearTimeout(h.timer);
  h.timer = keepMs > 0 ? setTimeout(drop, keepMs) : undefined;
  if (keepMs <= 0) drop();
}

let listening = false;
function listen() {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  // the app goes to the background: close a camera nobody is using
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && held && held.users === 0) drop();
  });
  window.addEventListener('pagehide', () => {
    if (held && held.users === 0) drop();
  });
}

/**
 * The held camera stream when it is still running, else a new one from `open` (which may prompt). Every acquire needs
 * a releaseCamera. Two pages asking at once (React StrictMode mounts twice) share one request.
 */
export async function acquireCamera(open: () => Promise<MediaStream>): Promise<MediaStream> {
  listen();
  if (held && isLive(held.stream)) {
    if (held.timer) clearTimeout(held.timer);
    held.timer = undefined;
    held.users++;
    return held.stream;
  }
  drop();
  if (!pending) {
    pending = open().finally(() => {
      pending = null;
    });
  }
  const stream = await pending;
  if (held && held.stream === stream) held.users++;
  else held = { stream, users: 1, timer: undefined };
  return stream;
}

/** The page is done with the camera: it stays open `keepMs` for the next one (0 = close now). */
export function releaseCamera(stream: MediaStream, keepMs = HOLD_MS) {
  if (!held || held.stream !== stream) {
    stream.getTracks().forEach((t) => t.stop());
    return;
  }
  held.users = Math.max(0, held.users - 1);
  if (held.users === 0) idle(held, keepMs);
}

/** A stream opened elsewhere (the Permissions page's request) is kept for the first scan instead of closed. */
export function holdCamera(stream: MediaStream, keepMs = HOLD_MS) {
  listen();
  if (held && held.stream !== stream) drop();
  held = { stream, users: 0, timer: undefined };
  idle(held, keepMs);
}

/** Closes the camera now (tests, sign-out). */
export function closeCamera() {
  drop();
}

/** For tests: is a camera stream held, and by how many pages. */
export const heldCamera = () => (held ? { users: held.users, idle: held.users === 0 } : null);
