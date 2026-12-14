// Device permissions asked on Tutorial (slide 3) and Permissions. Results are kept in localStorage 'bcq.perms'
// so the map and the camera games know what the player allowed. Refusing is fine: camera games switch to their
// fallback game and the map shows no position dot (docs/02 Permissions).
import { requestMotionPermission } from '@/games/_shared/capabilities';
import { openRearCamera } from '@/games/_shared/camera';
import { holdCamera } from '@/games/_shared/cameraHold';

export type PermResult = 'granted' | 'denied' | 'off';
export interface Perms {
  camera?: PermResult;
  location?: PermResult;
  motion?: PermResult;
}

const KEY = 'bcq.perms';

export function getPerms(): Perms {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') as Perms;
  } catch {
    return {};
  }
}

export function savePerms(patch: Perms): Perms {
  const next = { ...getPerms(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode */
  }
  return next;
}

/** Browser permission state without prompting (null = cannot tell, e.g. Safari for camera). */
export async function queryPermission(name: 'camera' | 'geolocation'): Promise<PermissionState | null> {
  try {
    const s = await navigator.permissions?.query({ name: name as PermissionName });
    return s?.state ?? null;
  } catch {
    return null;
  }
}

/**
 * Opens the back camera once (permission prompt). The stream is kept a few minutes for the first QR scan
 * (games/_shared/cameraHold.ts: browsers that ask on every opening do not ask again then), then closed.
 */
export async function requestCamera(): Promise<PermResult> {
  if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) return 'denied';
  try {
    holdCamera(await openRearCamera());
    return 'granted';
  } catch {
    return 'denied';
  }
}

/** One position fix (permission prompt). A timeout still counts as allowed: only PERMISSION_DENIED is a refusal. */
export function requestLocation(): Promise<PermResult> {
  if (!('geolocation' in navigator)) return Promise.resolve('denied');
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      () => resolve('granted'),
      (e) => resolve(e.code === e.PERMISSION_DENIED ? 'denied' : 'granted'),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    ),
  );
}

/** iOS motion sensors (AR / tilt games) — must run inside the same tap as the camera request. */
export async function requestMotion(): Promise<PermResult> {
  return (await requestMotionPermission()) ? 'granted' : 'denied';
}
