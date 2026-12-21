// ShopScan (/shop, /shop/scan) · design: handoff/design/screens/ShopScan.dc.html (docs/02 §8, docs/08).
// Back camera reads the discount QR on the customer's phone (<QrScanner>), or staff type the short code under it
// → /shop/confirm/<token|code> (ShopConfirm looks it up; a bad QR shows ShopError there). Below: today's count and
// discount total with the latest 3 rows (GET /shop/history) and the way to the full history.
// The design's "จำลอง: สแกนไม่ผ่าน" link and "จำลอง: สแกนสำเร็จ" button are prototype-only (docs/11 A) and not
// built; the link's slot holds "ออกจากระบบ" (a shared counter device needs a way out).
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import type { ShopHistoryRow, ShopMe } from '@bcq/shared';
import { VISUAL_MODE } from '@/app/env';
import { useShopHistory, useShopLogout } from '@/api/shop';
import { QrScanner } from '@/components/QrScanner';
import { RequireShop, useShopSessionExpired } from '../_shared/RequireShop';
import { redeemCodeFrom } from '../_shared/code';
import { C, HEAD, SANS, bkkTime, errorText, money, num, pageStyle, useShopPage } from '../_shared/ui';
import { DemoSlot } from '@/demo';

export default function ShopScanPage() {
  useShopPage('สแกนส่วนลด');
  return <RequireShop>{(me) => <ShopScan me={me} />}</RequireShop>;
}

function ShopScan({ me }: { me: ShopMe }) {
  const nav = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [camOff, setCamOff] = useState(false);
  const [going, setGoing] = useState(false);
  const logout = useShopLogout();

  function open(text: string, typed: boolean) {
    const c = redeemCodeFrom(text);
    if (!c) {
      setError(typed ? 'รหัสไม่ถูกต้อง รหัสมี 8 ตัวอักษร เช่น 7F3K-9Q2M' : 'QR นี้ไม่ใช่ QR ส่วนลดของเกม');
      return;
    }
    setError('');
    setGoing(true);
    nav(`/shop/confirm/${encodeURIComponent(c)}`);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!code.trim()) {
      setError('กรอกรหัสที่อยู่ใต้ QR บนมือถือลูกค้า');
      return;
    }
    open(code, true);
  }

  return (
    <div style={pageStyle}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 12.5, lineHeight: '20px', color: C.muted }}>สำหรับพนักงานร้าน</div>
          <h1 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 20, lineHeight: '32px' }}>
            {me.shop.name.th ?? ''}
          </h1>
        </div>
        <span
          style={{
            height: 32,
            padding: '0 12px',
            borderRadius: 999,
            background: C.okBg,
            display: 'inline-flex',
            alignItems: 'center',
            fontSize: 13,
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          พนักงาน: {me.display_name}
        </span>
      </div>

      <div
        style={{
          height: 360,
          borderRadius: 20,
          background: C.ink,
          position: 'relative',
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <QrScanner
          enabled={!VISUAL_MODE}
          paused={going}
          fallback={null}
          onError={() => setCamOff(true)}
          onResult={(text) => open(text, false)}
        />
        <span
          style={{
            position: 'absolute',
            top: 14,
            left: 0,
            right: 0,
            textAlign: 'center',
            fontSize: 13,
            color: C.camCaption,
          }}
        >
          ภาพจากกล้อง
        </span>
        <div
          aria-hidden="true"
          style={{ position: 'relative', width: 220, height: 220, borderRadius: 18, border: `3px solid ${C.frame}` }}
        />
        <span
          role={camOff ? 'status' : undefined}
          style={{
            position: 'absolute',
            bottom: 16,
            left: 12,
            right: 12,
            textAlign: 'center',
            fontSize: 15,
            color: C.cream,
          }}
        >
          {camOff ? 'เปิดกล้องไม่ได้ พิมพ์รหัสใต้ QR ด้านล่างแทน' : 'สแกน QR ส่วนลดบนมือถือลูกค้า'}
        </span>
      </div>

      <form onSubmit={submit} noValidate style={{ display: 'flex', gap: 8 }}>
        <input
          aria-label="กรอกรหัสแลกแทนการสแกน"
          placeholder="กรอกรหัสแทน เช่น 7F3K-9Q2M"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          style={{
            flex: 1,
            minWidth: 0,
            height: 48,
            boxSizing: 'border-box',
            padding: '0 12px',
            borderRadius: 14,
            border: `1.5px solid ${C.field}`,
            background: '#FFFFFF',
            fontFamily: SANS,
            fontSize: 15,
            color: C.ink,
          }}
        />
        <button
          type="submit"
          disabled={going}
          style={{
            boxSizing: 'content-box',
            border: 0,
            display: 'flex',
            alignItems: 'center',
            height: 48,
            padding: '0 16px',
            borderRadius: 14,
            background: C.ink,
            color: C.cream,
            fontFamily: HEAD,
            fontWeight: 600,
            fontSize: 15,
            flexShrink: 0,
          }}
        >
          ตรวจรหัส
        </button>
      </form>
      {error ? (
        <div role="alert" style={{ marginTop: -6, color: C.danger, fontSize: 15, fontWeight: 600 }}>
          {error}
        </div>
      ) : null}
      <DemoSlot page="shopScan" api={{ open: (text: string) => open(text, false) }} />

      <Today />

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontFamily: HEAD,
          fontSize: 14,
        }}
      >
        <Link to="/shop/history" style={{ position: 'relative' }}>
          ดูประวัติทั้งหมด ›
          <span aria-hidden="true" style={{ position: 'absolute', top: -14, bottom: -14, left: 0, right: 0 }} />
        </Link>
        <button
          type="button"
          disabled={logout.isPending}
          onClick={() => {
            // leave first: the guard would otherwise send the page to /shop/login?next=/shop/scan
            nav('/shop/login', { replace: true });
            logout.mutate();
          }}
          style={{
            position: 'relative',
            boxSizing: 'content-box',
            padding: 0,
            border: 0,
            background: 'none',
            color: C.danger,
            fontFamily: HEAD,
            fontSize: 14,
          }}
        >
          ออกจากระบบ
          <span aria-hidden="true" style={{ position: 'absolute', top: -14, bottom: -14, left: 0, right: 0 }} />
        </button>
      </div>
    </div>
  );
}

// line heights reproduce the design's box sizes (its screenshot used other font metrics)
const rowStyle = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: 8,
  fontSize: 13.5,
  lineHeight: '22px',
} as const;

function rowRight(r: ShopHistoryRow) {
  return r.kind === 'discount' ? `ลด ${money(r.discount_baht ?? 0)} บาท` : 'แลกของรางวัล';
}

/** "วันนี้ 23 รายการ · ลด 690 บาท" + the latest 3 rows. */
function Today() {
  const h = useShopHistory();
  useShopSessionExpired(h.error);
  const box = {
    background: C.cream,
    borderRadius: 16,
    padding: '12px 14px',
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  } as const;
  const head = (right: string) => (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        gap: 8,
        fontFamily: HEAD,
        fontWeight: 600,
        fontSize: 15,
        lineHeight: '24px',
      }}
    >
      <span>วันนี้</span>
      <span>{right}</span>
    </div>
  );
  if (h.isPending)
    return (
      <div style={box} aria-busy="true">
        {head('…')}
      </div>
    );
  if (h.isError)
    return (
      <div style={box}>
        {head('')}
        <div role="alert" style={{ ...rowStyle, color: C.danger }}>
          {errorText(h.error)}
        </div>
      </div>
    );
  const t = h.data.totals;
  return (
    <section aria-label="รายการวันนี้" style={box}>
      {head(`${num(t.count)} รายการ ลด ${money(t.discount_baht)} บาท`)}
      {h.data.rows.slice(0, 3).map((r) => (
        <div key={r.code + r.redeemed_at} style={rowStyle}>
          <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {bkkTime(r.redeemed_at)} {r.nickname}
          </span>
          <span style={{ flexShrink: 0 }}>{rowRight(r)}</span>
        </div>
      ))}
      {h.data.rows.length === 0 ? <div style={{ ...rowStyle, color: C.muted }}>ยังไม่มีรายการวันนี้</div> : null}
    </section>
  );
}
