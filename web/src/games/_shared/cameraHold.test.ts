import { afterEach, describe, expect, it, vi } from 'vitest';
import { HOLD_MS, acquireCamera, closeCamera, heldCamera, holdCamera, releaseCamera } from './cameraHold';

function fakeStream() {
  const track = { readyState: 'live' as MediaStreamTrackState, stop: vi.fn(() => (track.readyState = 'ended')), getSettings: () => ({}), applyConstraints: vi.fn(() => Promise.resolve()) };
  return { stream: { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream, track };
}

describe('cameraHold (owner, 2026-12-08: ask for the camera once)', () => {
  afterEach(() => {
    closeCamera();
    vi.useRealTimers();
  });

  it('reuses the open camera for the next page instead of asking again', async () => {
    const { stream, track } = fakeStream();
    const open = vi.fn(() => Promise.resolve(stream));
    const a = await acquireCamera(open);
    releaseCamera(a);
    expect(track.stop).not.toHaveBeenCalled();
    expect(heldCamera()).toEqual({ users: 0, idle: true });
    const b = await acquireCamera(open);
    expect(b).toBe(stream);
    expect(open).toHaveBeenCalledTimes(1);
    expect(heldCamera()).toEqual({ users: 1, idle: false });
  });

  it('closes HOLD_MS after the last user, and a new page then opens a new one', async () => {
    vi.useFakeTimers();
    const first = fakeStream();
    const second = fakeStream();
    const open = vi.fn().mockResolvedValueOnce(first.stream).mockResolvedValueOnce(second.stream);
    releaseCamera(await acquireCamera(open));
    vi.advanceTimersByTime(HOLD_MS - 1);
    expect(first.track.stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(first.track.stop).toHaveBeenCalledTimes(1);
    expect(heldCamera()).toBeNull();
    expect(await acquireCamera(open)).toBe(second.stream);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('two pages at once share one request; it stays open while either uses it', async () => {
    vi.useFakeTimers();
    const { stream, track } = fakeStream();
    const open = vi.fn(() => Promise.resolve(stream));
    const [a, b] = await Promise.all([acquireCamera(open), acquireCamera(open)]);
    expect(open).toHaveBeenCalledTimes(1);
    expect(heldCamera()?.users).toBe(2);
    releaseCamera(a);
    vi.advanceTimersByTime(HOLD_MS * 2);
    expect(track.stop).not.toHaveBeenCalled();
    releaseCamera(b, 0);
    expect(track.stop).toHaveBeenCalledTimes(1);
  });

  it('a stream that died (the system took the camera) is replaced', async () => {
    const dead = fakeStream();
    const fresh = fakeStream();
    const open = vi.fn().mockResolvedValueOnce(dead.stream).mockResolvedValueOnce(fresh.stream);
    releaseCamera(await acquireCamera(open));
    dead.track.readyState = 'ended';
    expect(await acquireCamera(open)).toBe(fresh.stream);
  });

  it('holdCamera keeps the Permissions page stream for the first scan', async () => {
    const { stream } = fakeStream();
    holdCamera(stream);
    const open = vi.fn();
    expect(await acquireCamera(open)).toBe(stream);
    expect(open).not.toHaveBeenCalled();
  });

  it('a stream that is not the held one is just stopped', () => {
    const { stream, track } = fakeStream();
    releaseCamera(stream);
    expect(track.stop).toHaveBeenCalledTimes(1);
  });
});
