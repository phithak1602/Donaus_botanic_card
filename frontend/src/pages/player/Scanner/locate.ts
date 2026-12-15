export interface CheckinFix {
  lat: number;
  lng: number;
  accuracy: number | null;
}

export type LocateResult = { ok: true; fix: CheckinFix } | { ok: false; reason: "denied" | "unavailable" };

export const LOCATE_TIMEOUT_MS = 10_000;

export function locateForCheckin(timeoutMs = LOCATE_TIMEOUT_MS): Promise<LocateResult> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) return Promise.resolve({ ok: false, reason: "unavailable" });
  return new Promise((resolve) => {
    let done = false;
    const end = (r: LocateResult) => {
      if (done) return;
      done = true;
      clearTimeout(guard);
      resolve(r);
    };
    const guard = setTimeout(() => end({ ok: false, reason: "unavailable" }), timeoutMs + 1000);
    try {
      navigator.geolocation.getCurrentPosition(
        (p) =>
          end({
            ok: true,
            fix: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Number.isFinite(p.coords.accuracy) ? p.coords.accuracy : null },
          }),
        (e) => end({ ok: false, reason: e.code === e.PERMISSION_DENIED ? "denied" : "unavailable" }),
        { enableHighAccuracy: true, maximumAge: 15_000, timeout: timeoutMs },
      );
    } catch {
      end({ ok: false, reason: "unavailable" });
    }
  });
}
