// What the device can do. A missing capability sends the player to the station's fallback game (docs/05).
import type { Capability } from '../types';

export interface CapabilityOverrides {
  camera?: boolean;
  gyro?: boolean;
  geo?: boolean;
  webgl?: boolean;
}

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Quick check without prompting the user (permission prompts happen inside the game on a tap). */
export function missingCapabilities(needs: Capability[], ov: CapabilityOverrides = {}): Capability[] {
  const has: Record<Capability, () => boolean> = {
    camera: () => ov.camera ?? (!!navigator.mediaDevices?.getUserMedia && window.isSecureContext),
    gyro: () => ov.gyro ?? typeof window.DeviceOrientationEvent !== 'undefined',
    geo: () => ov.geo ?? 'geolocation' in navigator,
    webgl: () => ov.webgl ?? hasWebGL(),
  };
  return needs.filter((n) => !has[n]());
}

/** iOS 13+: motion/orientation sensors need a permission request from a user gesture. */
export async function requestMotionPermission(): Promise<boolean> {
  const D = (window as any).DeviceOrientationEvent;
  if (D && typeof D.requestPermission === 'function') {
    try {
      return (await D.requestPermission()) === 'granted';
    } catch {
      return false;
    }
  }
  return true;
}
