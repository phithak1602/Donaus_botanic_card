// Shared by the sign-in pages (Login, LoginPick): API error code → i18n key, where to go after sign-in.
import type { useNavigate } from 'react-router';
import type { useQueryClient } from '@tanstack/react-query';
import type { CurrentRunResponse } from '@bcq/shared';
import { R } from '@/app/paths';
import { runInUse } from '@/app/runInUse';
import { api, isApiError } from '@/api/client';

const KEYS: Record<string, string> = {
  PHONE_INVALID: 'login_err_phone_invalid',
  VALIDATION: 'login_err_phone_invalid',
  PIN_INVALID: 'login_err_pin_invalid',
  PIN_LOCKED: 'login_err_pin_locked_plain',
  PIN_WEAK: 'login_err_pin_weak',
  PIN_NOT_SET: 'login_err_pin_not_set',
  PHONE_TAKEN: 'login_err_phone_taken',
  APP_UPDATED: 'login_err_app_updated',
  RATE_LIMITED: 'login_err_rate_limited',
  NO_PENDING: 'login_err_no_pending',
  OFFLINE: 'erroffline_no_internet',
};

export function errorKey(e: unknown): string {
  return (isApiError(e) && KEYS[e.code]) || 'statusscreen_something_went_wrong';
}

/** sessionStorage key: players of one phone after POST /auth/pin/verify answered "choose" (read by LoginPick). */
export const PICK_KEY = 'bcq.pick';

/** After sign-in: continue the run if it is still active, otherwise choose a mode (docs/03 §1). */
export async function goAfterSignIn(qc: ReturnType<typeof useQueryClient>, nav: ReturnType<typeof useNavigate>) {
  let cur: CurrentRunResponse | null = null;
  try {
    cur = await api.get<CurrentRunResponse>('/me/run/current');
    qc.setQueryData(['run', 'current'], cur);
  } catch {
    /* no run info: start a new one */
  }
  nav(runInUse(cur?.run) ? R.MapScreen : R.Mode, { replace: true });
}
