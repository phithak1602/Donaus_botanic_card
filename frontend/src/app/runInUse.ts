import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import type { RunStatus } from '@bcq/shared';
import { R } from './paths';
import { getFlow } from './flow';
import { useFixtures } from '@/api/client';
import { useCurrentRun, useMe } from '@/api/onboarding';

export const runInUse = (run: { status: RunStatus } | null | undefined): boolean =>
  run?.status === 'active' || run?.status === 'completed';

export interface StartGate {
  demo: boolean;
  signedIn: boolean;
  run: { status: RunStatus } | null | undefined;
  addingPlayer: boolean;
}

export const mustLeaveStart = (g: StartGate): boolean => !g.demo && g.signedIn && !g.addingPlayer && runInUse(g.run);

export function useLeaveStartIfRunInUse(): boolean {
  const nav = useNavigate();
  const demo = useFixtures();
  const signedIn = !!useMe().data;
  const current = useCurrentRun(signedIn && !demo);
  const leave = mustLeaveStart({ demo, signedIn, run: current.data?.run, addingPlayer: !!getFlow().phoneVerified });
  useEffect(() => {
    if (leave) void nav(R.MapScreen, { replace: true });
  }, [leave, nav]);
  return leave;
}
