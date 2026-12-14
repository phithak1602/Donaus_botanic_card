// Sign-in hand-off to the home-screen app (owner's test on iPhone, 2026-12-08: after "add to home screen" (then on
// the Preload page, now the map's download popup) the app opened signed out and asked to register again). iOS gives a home-screen app its own cookies, apart from
// Safari, so the session cannot follow by itself:
//   • signed in on iPhone Safari: get a 2-hour code (POST /auth/handoff) and point <link rel=manifest> at the API's
//     copy whose start_url is /?handoff=<code> (the map also puts the code in its own URL, for an iOS that saves
//     the current address instead of start_url);
//   • the home-screen app opening with ?handoff=<code>: POST /auth/handoff/redeem → the same player is signed in,
//     then on to the map (or choose a mode when the run is over). A bad / old code only drops the parameter.
// Not in fixture / visual mode (no API).
import { useEffect, useState } from 'react';
import type { createBrowserRouter } from 'react-router';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { HANDOFF_PARAM, TRANSFER_PARAM, type CurrentRunResponse, type HandoffResponse, type Me } from '@bcq/shared';
import { api } from '@/api/client';
import { useMe } from '@/api/onboarding';
import { becomePlayer } from '@/api/session';
import { FIXTURE_MODE, VISUAL_MODE } from './env';
import { R } from './paths';
import { runInUse } from './runInUse';
import { isIos, isStandalone } from '@/offline/installPrompt';

type AppRouter = Pick<ReturnType<typeof createBrowserRouter>, 'navigate'>;

/** renew the code well before its 2 hours are up */
const RENEW_MS = 90 * 60_000;

let current: string | null = null;
const listeners = new Set<(c: string | null) => void>();
const publish = (c: string | null) => {
  current = c;
  listeners.forEach((l) => l(c));
};

/** the latest hand-off code of the signed-in player on iPhone Safari (null elsewhere) */
export function useHandoffCode(): string | null {
  const [c, setC] = useState(current);
  useEffect(() => {
    listeners.add(setC);
    setC(current);
    return () => void listeners.delete(setC);
  }, []);
  return c;
}

function pointManifest(href: string) {
  let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'manifest';
    document.head.appendChild(link);
  }
  link.href = href;
}

export function handoffCodeInUrl(search = location.search): string | null {
  return new URLSearchParams(search).get(HANDOFF_PARAM);
}

/** the URL without ?handoff=… (history only, no navigation) */
function dropParam(name: string = HANDOFF_PARAM) {
  const u = new URL(location.href);
  if (!u.searchParams.has(name)) return;
  u.searchParams.delete(name);
  history.replaceState(history.state, '', `${u.pathname}${u.search}${u.hash}`);
}

export async function redeemHandoff(qc: QueryClient, router: AppRouter, code: string) {
  try {
    const r = await api.post<{ player: Me }>('/auth/handoff/redeem', { code });
    becomePlayer(qc, r.player);
    let cur: CurrentRunResponse | null = null;
    try {
      cur = await api.get<CurrentRunResponse>('/me/run/current');
      qc.setQueryData(['run', 'current'], cur);
    } catch {
      /* no run info: the pages ask again */
    }
    dropParam();
    await router.navigate(runInUse(cur?.run) ? R.MapScreen : R.Mode, { replace: true });
  } catch {
    dropParam();
  }
}

export function transferCodeInUrl(search = location.search): string | null {
  return new URLSearchParams(search).get(TRANSFER_PARAM);
}

const transfersTried = new Set<string>();

export async function redeemTransfer(qc: QueryClient, router: AppRouter, code: string) {
  if (transfersTried.has(code)) return;
  transfersTried.add(code);
  try {
    const r = await api.post<{ player: Me }>('/auth/transfer/redeem', { code });
    becomePlayer(qc, r.player);
    let cur: CurrentRunResponse | null = null;
    try {
      cur = await api.get<CurrentRunResponse>('/me/run/current');
      qc.setQueryData(['run', 'current'], cur);
    } catch {
      cur = null;
    }
    dropParam(TRANSFER_PARAM);
    await router.navigate(runInUse(cur?.run) ? R.MapScreen : R.Mode, { replace: true });
  } catch {
    dropParam(TRANSFER_PARAM);
    await router.navigate(R.Login, { replace: true, state: { transfer: 'failed' } });
  }
}

/** mounted once in App */
export function HomeScreenHandoff({ router }: { router: AppRouter }) {
  const qc = useQueryClient();
  const off = FIXTURE_MODE || VISUAL_MODE;
  const me = useMe();
  const playerId = me.data?.id ?? null;

  // the home-screen app opened with a code: sign in (once)
  useEffect(() => {
    if (off) return;
    const code = handoffCodeInUrl();
    if (code && isStandalone()) void redeemHandoff(qc, router, code);
    const transfer = transferCodeInUrl();
    if (transfer) void redeemTransfer(qc, router, transfer);
  }, [off, qc, router]);

  // signed in on iPhone Safari: keep a fresh code in the manifest
  useEffect(() => {
    if (off || playerId == null || !isIos() || isStandalone()) return;
    let stop = false;
    const renew = async () => {
      try {
        const r = await api.post<HandoffResponse>('/auth/handoff', {});
        if (stop) return;
        pointManifest(r.manifest_url);
        publish(r.code);
      } catch {
        /* offline: the app opens signed out, the player signs in with the phone number */
      }
    };
    void renew();
    const id = setInterval(() => void renew(), RENEW_MS);
    return () => {
      stop = true;
      clearInterval(id);
      publish(null);
    };
  }, [off, playerId]);

  return null;
}
