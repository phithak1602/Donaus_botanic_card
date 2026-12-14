import { describe, expect, it } from 'vitest';
import type { RunStatus } from '@bcq/shared';
import { mustLeaveStart, runInUse } from './runInUse';

const run = (status: RunStatus) => ({ status });

describe('runInUse', () => {
  it('counts an active run and a completed run that is still valid, as the server does', () => {
    expect(runInUse(run('active'))).toBe(true);
    expect(runInUse(run('completed'))).toBe(true);
  });

  it('does not count an expired or refunded run, or no run', () => {
    expect(runInUse(run('expired'))).toBe(false);
    expect(runInUse(run('refunded'))).toBe(false);
    expect(runInUse(null)).toBe(false);
    expect(runInUse(undefined)).toBe(false);
  });
});

describe('mustLeaveStart', () => {
  const base = { demo: false, signedIn: true, run: run('completed'), addingPlayer: false };

  it('sends a signed-in player whose run is in use away from the start pages', () => {
    expect(mustLeaveStart(base)).toBe(true);
    expect(mustLeaveStart({ ...base, run: run('active') })).toBe(true);
  });

  it('lets a signed-out player or a player without a run choose a mode', () => {
    expect(mustLeaveStart({ ...base, signedIn: false })).toBe(false);
    expect(mustLeaveStart({ ...base, run: null })).toBe(false);
    expect(mustLeaveStart({ ...base, run: run('expired') })).toBe(false);
  });

  it('keeps "add a player" on the same phone and the design fixtures working', () => {
    expect(mustLeaveStart({ ...base, addingPlayer: true })).toBe(false);
    expect(mustLeaveStart({ ...base, demo: true })).toBe(false);
  });
});
