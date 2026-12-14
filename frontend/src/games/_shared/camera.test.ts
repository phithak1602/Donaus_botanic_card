import { afterEach, describe, expect, it, vi } from 'vitest';
import { CameraError, cameraFallbackReason, mapCameraError, startCamera } from './camera';
import { closeCamera } from './cameraHold';
import { angleDiff, orientationToView, smoothView } from './gyro';

const domErr = (name: string) => Object.assign(new Error(name), { name });

describe('camera', () => {
  afterEach(() => {
    closeCamera();
    vi.unstubAllGlobals();
  });

  it('maps getUserMedia errors to capability codes', () => {
    expect(mapCameraError(domErr('NotAllowedError'))).toBe('denied');
    expect(mapCameraError(domErr('SecurityError'))).toBe('denied');
    expect(mapCameraError(domErr('NotFoundError'))).toBe('not_found');
    expect(mapCameraError(domErr('OverconstrainedError'))).toBe('not_found');
    expect(mapCameraError(domErr('NotReadableError'))).toBe('in_use');
    expect(mapCameraError(new CameraError('insecure'))).toBe('insecure');
    expect(mapCameraError('weird')).toBe('unknown');
    expect(cameraFallbackReason('denied')).toBe('camera:denied');
  });

  it('refuses outside a secure context', async () => {
    vi.stubGlobal('isSecureContext', false);
    await expect(startCamera()).rejects.toMatchObject({ code: 'insecure' });
  });

  it('asks for the rear camera, retries without constraints when there is none; stop() hands it back to the hold', async () => {
    vi.stubGlobal('isSecureContext', true);
    const stopTrack = vi.fn();
    const track = { stop: stopTrack, readyState: 'live' };
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
    const gum = vi.fn().mockRejectedValueOnce(domErr('OverconstrainedError')).mockResolvedValueOnce(stream);
    vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia: gum } });
    const h = await startCamera();
    expect(gum.mock.calls[0][0].video.facingMode).toEqual({ ideal: 'environment' });
    expect(gum.mock.calls[1][0]).toEqual({ audio: false, video: true });
    h.stop();
    h.stop();
    // kept open for the next page (no new prompt), closed when the hold ends
    expect(stopTrack).not.toHaveBeenCalled();
    const again = await startCamera();
    expect(gum).toHaveBeenCalledTimes(2);
    expect(again.stream).toBe(stream);
    again.stop();
    closeCamera();
    expect(stopTrack).toHaveBeenCalledTimes(1);
  });

  it('reports a refusal as "denied"', async () => {
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(domErr('NotAllowedError')) } });
    await expect(startCamera()).rejects.toMatchObject({ code: 'denied' });
  });
});

describe('gyro maths', () => {
  it('angleDiff wraps around 360', () => {
    expect(angleDiff(10, 350)).toBe(20);
    expect(angleDiff(350, 10)).toBe(-20);
    expect(angleDiff(180, 0)).toBe(180);
  });

  it('phone upright facing north = yaw 0, pitch 0; tilted up = positive pitch', () => {
    expect(orientationToView(0, 90, 0)).toEqual({ yaw: 0, pitch: 0 });
    expect(orientationToView(90, 120, 0)).toEqual({ yaw: 270, pitch: 30 });
    expect(orientationToView(0, 0, 0).pitch).toBe(-90);
  });

  it('smoothing takes the short way across 0°', () => {
    const v = smoothView({ yaw: 350, pitch: 0 }, { yaw: 10, pitch: 10 }, 0.5);
    expect(v.yaw).toBe(0);
    expect(v.pitch).toBe(5);
  });
});
