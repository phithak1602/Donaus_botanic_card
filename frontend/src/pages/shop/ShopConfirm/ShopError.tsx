// ShopError (same route as ShopConfirm: /shop/confirm/:token) · design: handoff/design/screens/ShopError.dc.html.
// Shown when the QR cannot be used: expired (410 REDEEM_EXPIRED or the countdown ran out), used (409 REDEEM_USED),
// cancelled by the player (409 REDEEM_CANCELLED) or not found (404 REDEEM_NOT_FOUND). The design draws "expired";
// the other kinds keep its layout with their own icon and words. Minutes and the minimum GP come from settings.
import { Link } from 'react-router';
import { usePublicSettings } from '@/api/settings';
import { BackHeader, C, HEAD, btnGreen, num, pageStyle } from '../_shared/ui';

export type ShopErrorKind = 'expired' | 'used' | 'cancelled' | 'not_found';

export const ERROR_KIND: Record<string, ShopErrorKind> = {
  REDEEM_EXPIRED: 'expired',
  REDEEM_USED: 'used',
  REDEEM_CANCELLED: 'cancelled',
  REDEEM_NOT_FOUND: 'not_found',
};

const ICON: Record<ShopErrorKind, string> = {
  // clock (design)
  expired: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  // tick (already done)
  used: 'M5 12.5l4.5 4.5L19 7.5',
  // slashed circle
  cancelled: 'M5.6 5.6l12.8 12.8M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  // magnifier with a cross
  not_found: 'M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM21 21l-5.2-5.2M8 8l5 5M13 8l-5 5',
};

export function ShopError({ kind }: { kind: ShopErrorKind }) {
  const s = usePublicSettings().data;
  const minutes = s?.redeem?.token_minutes ?? 5;
  const minGp = s?.redeem?.min_gp ?? 500;
  const pct = s?.redeem?.max_bill_pct ?? 50;

  const main: Record<ShopErrorKind, [string, string]> = {
    expired: ['QR หมดอายุแล้ว', `QR ส่วนลดใช้ได้ ${minutes} นาที ให้ลูกค้ากดสร้าง QR ใหม่`],
    used: ['QR นี้ถูกใช้ไปแล้ว', 'QR ใช้ได้ครั้งเดียว ให้ลูกค้าดูประวัติในแอป'],
    cancelled: ['ลูกค้ายกเลิก QR นี้แล้ว', 'ให้ลูกค้ากดสร้าง QR ใหม่ในแอป'],
    not_found: ['ไม่พบ QR นี้', 'ตรวจรหัสอีกครั้ง หรือให้ลูกค้าเปิด QR ในแอปใหม่'],
  };
  const [title, detail] = main[kind];
  const others = [
    kind === 'used' ? `QR หมดอายุ (ใช้ได้ ${minutes} นาที) → ให้ลูกค้าสร้าง QR ใหม่` : 'QR นี้ถูกใช้ไปแล้ว → ให้ลูกค้าดูประวัติในแอป',
    `GP ไม่พอ หรือต่ำกว่าขั้นต่ำ ${num(minGp)} GP`,
    `ส่วนลดเกิน${pct === 50 ? 'ครึ่งบิล' : ` ${pct}% ของบิล`} → ระบบลดให้เท่าที่ได้`,
    'ร้านพักรายการ → ติดต่อเจ้าหน้าที่สวน',
  ];

  return (
    <div style={pageStyle}>
      <BackHeader to="/shop/scan" title="ใช้ส่วนลดไม่ได้" />
      <div
        role="alert"
        style={{
          background: C.offBg,
          borderRadius: 16,
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 8,
          textAlign: 'center',
        }}
      >
        <span
          style={{
            width: 64,
            height: 64,
            borderRadius: '50%',
            background: C.issue,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <svg
            width="34"
            height="34"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2.6"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d={ICON[kind]} />
          </svg>
        </span>
        <span style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 20 }}>{title}</span>
        {/* max width: the design font is wider and wraps the expired message before "ใหม่"; keep its 2 lines */}
        <span style={{ fontSize: 15, lineHeight: '25px', maxWidth: 290 }}>{detail}</span>
      </div>
      <div
        style={{
          border: `1px solid ${C.line}`,
          borderRadius: 16,
          padding: '12px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          fontSize: 14,
        }}
      >
        <span style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 15, lineHeight: '26px' }}>กรณีอื่นที่อาจเจอ</span>
        {others.map((o) => (
          <span key={o} style={{ lineHeight: '22px' }}>
            • {o}
          </span>
        ))}
      </div>
      <Link to="/shop/scan" style={{ ...btnGreen, marginTop: 'auto' }}>
        สแกนใหม่
      </Link>
    </div>
  );
}
