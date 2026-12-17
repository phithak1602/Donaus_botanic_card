import { describe, expect, it, vi } from 'vitest';
import { loadConfig, mockScanAllowed } from '../src/config';
import { AppError } from '../src/lib/errors';
import { checkPlayZone } from '../src/modules/checkins/service';

const ZONE = { enabled: true, south: 18.886315, west: 98.8611, north: 18.888385, east: 98.86285, margin_m: 50 };

function codeOf(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    return e instanceof AppError ? `${e.status} ${e.code}` : 'other';
  }
}

describe('mock station scans', () => {
  const base = loadConfig(process.env);

  it('are on in development and tests', () => {
    for (const NODE_ENV of ['development', 'test'] as const) {
      expect(mockScanAllowed({ ...base, NODE_ENV })).toBe(true);
    }
  });

  it('are off in production', () => {
    expect(mockScanAllowed({ ...base, NODE_ENV: 'production' })).toBe(false);
  });
});

describe('a server .env written before sign-in moved to PIN', () => {
  it('still loads, and warns only about the mock payment', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const c = loadConfig({
        ...process.env,
        NODE_ENV: 'production',
        PAYMENT_PROVIDER: 'mock',
        SMS_PROVIDER: 'mock',
        SMS_API_URL: '',
        TEST_MODE: 'true',
      });
      expect(c.NODE_ENV).toBe('production');
      expect(Object.keys(c)).not.toContain('SMS_PROVIDER');
      expect(Object.keys(c)).not.toContain('TEST_MODE');
      expect(warn.mock.calls.map((a) => String(a[0]))).toEqual([
        '[config] PAYMENT_PROVIDER=mock in production: orders are marked paid without money',
      ]);
    } finally {
      warn.mockRestore();
    }
  });
});

describe('checkPlayZone', () => {
  it('does nothing when the zone is off or missing', () => {
    const none = { lat: null, lng: null, accuracy: null };
    expect(codeOf(() => checkPlayZone({}, none))).toBeNull();
    expect(codeOf(() => checkPlayZone({ play_zone: { ...ZONE, enabled: false } }, none))).toBeNull();
  });

  it('needs a position when the zone is on', () => {
    expect(codeOf(() => checkPlayZone({ play_zone: ZONE }, { lat: null, lng: null, accuracy: null }))).toBe(
      '400 LOCATION_REQUIRED',
    );
    expect(codeOf(() => checkPlayZone({ play_zone: ZONE }, { lat: 18.8873, lng: null, accuracy: 5 }))).toBe(
      '400 LOCATION_REQUIRED',
    );
  });

  it('passes inside and refuses outside with 403', () => {
    expect(codeOf(() => checkPlayZone({ play_zone: ZONE }, { lat: 18.8873, lng: 98.862, accuracy: 20 }))).toBeNull();
    expect(codeOf(() => checkPlayZone({ play_zone: ZONE }, { lat: 18.8955, lng: 98.8611, accuracy: 10 }))).toBe(
      '403 OUT_OF_ZONE',
    );
  });
});

describe('admin settings keep the free play flag', () => {
  it('the payment row may carry free_play, but only as true or false', async () => {
    const { validateSetting } = await import('../src/modules/admin-finance/settings');
    const old = { promptpay_qr_minutes: 10, card_pending_minutes: 30, free_play: true };
    expect(
      validateSetting('payment', old, { promptpay_qr_minutes: 15, card_pending_minutes: 30, free_play: true }),
    ).toEqual([]);
    expect(validateSetting('payment', old, { promptpay_qr_minutes: 15, card_pending_minutes: 30 })).toEqual([]);
    expect(
      validateSetting('payment', old, { promptpay_qr_minutes: 15, card_pending_minutes: 30, free_play: 'yes' }).length,
    ).toBeGreaterThan(0);
  });
});
