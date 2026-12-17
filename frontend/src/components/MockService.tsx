// Mock payment helper for testing the real flow (API + database) on a phone, where the mock checkout QR is out of
// reach. (A mock scan is a button on the map's station card.) It renders only when the server says it is in mock mode:
//   MockPayButtons  ← POST /orders answered `mock_payment: true` (PAYMENT_PROVIDER=mock)
// A real payment gateway never sends that field, so players never see this box. Thai only: a tester's
// tool, not player text (no i18n keys). Hidden in visual mode so design comparisons are unchanged.
import { useState, type CSSProperties } from 'react';
import { api } from '@/api/client';
import { VISUAL_MODE } from '@/app/env';

const YELLOW = '#FFE066';
const INK = '#3A2E00';

const box: CSSProperties = {
  border: `2px dashed ${INK}`,
  borderRadius: 14,
  background: '#FFF6CC',
  color: INK,
  padding: '10px 12px',
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  fontFamily: 'Sarabun, Prompt, sans-serif',
  fontSize: 16,
  lineHeight: 1.35,
};

const button: CSSProperties = {
  minHeight: 48,
  padding: '6px 12px',
  borderRadius: 12,
  border: `2px dashed ${INK}`,
  background: YELLOW,
  color: INK,
  fontFamily: 'Sarabun, Prompt, sans-serif',
  fontWeight: 800,
  fontSize: 16,
  cursor: 'pointer',
};

/** "Payment succeeded / failed" for an order of the mock payment gateway; `onDone` gets the new order status. */
export function MockPayButtons({
  orderCode,
  enabled,
  onDone,
}: {
  orderCode: string | null | undefined;
  enabled: boolean | undefined;
  onDone(status: string): void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!enabled || !orderCode || VISUAL_MODE) return null;
  const pay = async (result: 'paid' | 'failed') => {
    if (busy) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post<{ order_id: number; status: string }>(
        `/payments/mock/checkout/${encodeURIComponent(orderCode)}`,
        { result },
      );
      onDone(r.status);
    } catch (e) {
      setErr((e as Error)?.message ?? 'ไม่สำเร็จ');
      setBusy(false);
    }
  };
  return (
    <div style={box} data-testid="mock-pay" role="note">
      <span>ระบบจ่ายเงินจำลอง (ไม่มีการตัดเงินจริง) คำสั่งซื้อ {orderCode}</span>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button type="button" style={button} disabled={busy} onClick={() => void pay('paid')}>
          จำลอง: จ่ายเงินสำเร็จ
        </button>
        <button
          type="button"
          style={{ ...button, background: '#fff' }}
          disabled={busy}
          onClick={() => void pay('failed')}
        >
          จำลอง: จ่ายไม่สำเร็จ
        </button>
      </div>
      {err ? (
        <span role="alert" style={{ color: '#B3261E', fontWeight: 700 }}>
          {err}
        </span>
      ) : null}
    </div>
  );
}
