import type { AgeGroup, GroupSizes, OrderKind, Prices } from '../types';

export type SeatCheck = { ok: true } | { ok: false; code: 'SEATS_RANGE' };

/** Seats allowed per order kind (team 2–6, school ≥ 10 by default; solo = 1). */
export function checkSeats(kind: OrderKind, seats: number, sizes: GroupSizes): SeatCheck {
  if (!Number.isInteger(seats) || seats < 1) return { ok: false, code: 'SEATS_RANGE' };
  if (kind === 'solo') return seats === 1 ? { ok: true } : { ok: false, code: 'SEATS_RANGE' };
  const r = sizes[kind];
  if (seats < r.min) return { ok: false, code: 'SEATS_RANGE' };
  if (r.max != null && seats > r.max) return { ok: false, code: 'SEATS_RANGE' };
  return { ok: true };
}

/** Price per person (THB) from settings.prices. */
export function pricePerSeat(kind: OrderKind, age: AgeGroup, prices: Prices): number {
  if (kind === 'team') return prices.team;
  if (kind === 'school') return prices.school;
  return age === 'under15' ? prices.solo_child : prices.solo_adult;
}

export function orderTotal(kind: OrderKind, age: AgeGroup, seats: number, prices: Prices) {
  const each = pricePerSeat(kind, age, prices);
  return { each, amount: each * seats, agePrice: kind === 'solo' ? (age === 'under15' ? 'child' : 'adult') : 'group' } as const;
}
