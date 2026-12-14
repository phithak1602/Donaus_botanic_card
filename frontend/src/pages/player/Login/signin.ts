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
  OTP_INVALID: 'login_err_otp_invalid',
  OTP_EXPIRED: 'login_err_otp_expired',
  OTP_TOO_MANY_ATTEMPTS: 'login_err_too_many',
  RATE_LIMITED: 'login_err_rate_limited',
  NO_PENDING: 'login_err_no_pending',
  OFFLINE: 'erroffline_no_internet',
};

export function errorKey(e: unknown): string {
  return (isApiError(e) && KEYS[e.code]) || 'statusscreen_something_went_wrong';
}

/** sessionStorage key: players of one phone after POST /auth/verify answered "choose" (read by LoginPick). */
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
