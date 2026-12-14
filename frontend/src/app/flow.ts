// What the player chose on the way in (Mode → Register → Payment, or JoinGroup → Register), kept for the tab
// in sessionStorage so a reload on any step keeps the choices. Cleared after PaySuccess / joining a group.
import type { Mode, OrderKind } from '@bcq/shared';

export interface Flow {
  /** solo / team / school (Mode) */
  kind?: OrderKind;
  mode?: Mode;
  /** team / school seat count (Mode) */
  seats?: number;
  /** team / school name typed on Register */
  groupName?: string;
  /** set by JoinGroup: Register then joins this group instead of paying */
  join?: { groupId: number; code: string; kind: 'team' | 'school'; mode: Mode; name: string };
  /** set by LoginPick "+ add a player": Register skips the OTP (cookie bcq_pending is still valid) */
  phoneVerified?: string;
  /** last order created on Payment */
  orderId?: number;
}

const KEY = 'bcq.flow';

export function getFlow(): Flow {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) || '{}') as Flow;
  } catch {
    return {};
  }
}

export function setFlow(patch: Partial<Flow>): Flow {
  const next = { ...getFlow(), ...patch };
  sessionStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

export function clearFlow() {
  sessionStorage.removeItem(KEY);
}
