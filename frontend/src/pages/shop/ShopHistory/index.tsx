// ShopHistory (/shop/history[?date=YYYY-MM-DD]) · design: handoff/design/screens/ShopHistory.dc.html (docs/02 §8, 08).
// The shop's redemptions of a Bangkok day (default today): count, discount total, rows newest first
// (time · nickname · bill · GP · staff · −baht) and the CSV of that day (GET /shop/history.csv, UTF-8 BOM).
// The date chip opens the native date picker. The list scrolls inside the page (the design clips it).
import { useRef } from 'react';
import { useSearchParams } from 'react-router';
import type { ShopHistoryRow } from '@bcq/shared';
import { shopHistoryCsvUrl, useShopHistory } from '@/api/shop';
import { RequireShop, useShopSessionExpired } from '../_shared/RequireShop';
import {
  BackHeader,
  C,
  HEAD,
  HitArea,
  bkkTime,
  bkkToday,
  errorText,
  money,
  num,
  pageStyle,
  thaiDay,
  useShopPage,
} from '../_shared/ui';

export default function ShopHistoryPage() {
  useShopPage('ประวัติรายการ');
  return <RequireShop>{() => <ShopHistory />}</RequireShop>;
}

function ShopHistory() {
  const [params, setParams] = useSearchParams();
  const asked = params.get('date');
  const date = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : undefined;
  const h = useShopHistory(date);
  useShopSessionExpired(h.error);
  const picker = useRef<HTMLInputElement>(null);
  const today = bkkToday();
  const day = h.data?.date ?? date ?? today;
  const isToday = !date || date === today;

  function openPicker() {
    const el = picker.current;
    if (!el) return;
    try {
      el.showPicker();
    } catch {
      el.focus();
      el.click();
    }
  }

  return (
    <div style={{ ...pageStyle, height: 'var(--fit-h, 100dvh)' }}>
      <BackHeader to="/shop/scan" title={isToday ? 'ประวัติวันนี้' : 'ประวัติรายการ'}>
        <span style={{ position: 'relative', flexShrink: 0 }}>
          <button
            type="button"
            onClick={openPicker}
            aria-label={`เลือกวัน (ตอนนี้ ${thaiDay(day)})`}
            style={{
              position: 'relative',
              height: 36,
              padding: '0 12px',
              borderRadius: 10,
              border: `1.5px solid ${C.field}`,
              background: '#FFFFFF',
              fontFamily: HEAD,
              fontSize: 13.5,
              color: C.ink,
            }}
          >
            {thaiDay(day)} ▾
            <HitArea y={6} />
          </button>
          <input
            ref={picker}
            type="date"
            tabIndex={-1}
            aria-hidden="true"
            value={day}
            max={today}
            onChange={(e) => {
              const v = e.target.value;
              if (!v) return;
              setParams(v === today ? {} : { date: v }, { replace: true });
            }}
            style={{
              position: 'absolute',
              right: 0,
              bottom: 0,
              width: 1,
              height: 1,
              opacity: 0,
              border: 0,
              padding: 0,
              pointerEvents: 'none',
            }}
          />
        </span>
      </BackHeader>

      {/* line heights reproduce the design's box sizes (its screenshot used other font metrics) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div style={{ background: C.okBg, borderRadius: 14, padding: 12 }}>
          <div style={{ fontSize: 13, lineHeight: '20px', color: C.label }}>รายการ</div>
          <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 24, lineHeight: '39px' }}>
            {h.data ? num(h.data.totals.count) : '–'}
          </div>
        </div>
        <div style={{ background: C.cream, borderRadius: 14, padding: 12 }}>
          <div style={{ fontSize: 13, lineHeight: '20px', color: C.label }}>ส่วนลดรวม</div>
          <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 24, lineHeight: '39px' }}>
            {h.data ? `${money(h.data.totals.discount_baht)} ฿` : '–'}
          </div>
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflowY: 'auto' }}>
        {h.isPending ? (
          <div role="status" style={{ padding: '10px 2px', fontSize: 15, color: C.muted }}>
            กำลังโหลด…
          </div>
        ) : h.isError ? (
          <div role="alert" style={{ padding: '10px 2px', fontSize: 15, color: C.danger, fontWeight: 600 }}>
            {errorText(h.error)}
          </div>
        ) : h.data.rows.length === 0 ? (
          <div style={{ padding: '10px 2px', fontSize: 15, color: C.muted }}>ยังไม่มีรายการในวันนี้</div>
        ) : (
          h.data.rows.map((r) => <Row key={r.code + r.redeemed_at} r={r} />)
        )}
      </div>

      <a
        href={shopHistoryCsvUrl(day)}
        download={`shop-history-${day}.csv`}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          height: 48,
          boxSizing: 'border-box',
          borderRadius: 14,
          border: `1.5px solid ${C.ink}`,
          background: '#FFFFFF',
          fontFamily: HEAD,
          fontWeight: 600,
          fontSize: 15,
          color: C.ink,
        }}
      >
        ส่งออก CSV
      </a>
    </div>
  );
}

function Row({ r }: { r: ShopHistoryRow }) {
  const sub =
    r.kind === 'discount'
      ? `บิล ${money(r.bill_amount ?? 0)} บาท ใช้ ${num(r.gp_used)} GP โดย ${r.staff_name}`
      : `${r.reward_name ?? 'ของรางวัล'} ใช้ ${num(r.gp_used)} GP โดย ${r.staff_name}`;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '10px 2px',
        borderBottom: `1px solid ${C.rowLine}`,
        fontSize: 14,
        flexShrink: 0,
      }}
    >
      <span style={{ width: 46, flexShrink: 0, color: C.muted }}>{bkkTime(r.redeemed_at)}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontFamily: HEAD, fontWeight: 600, fontSize: 14.5, lineHeight: '24px' }}>
          {r.nickname}
        </span>
        <span style={{ display: 'block', fontSize: 12.5, lineHeight: '19px', color: C.muted }}>{sub}</span>
      </span>
      <span style={{ fontFamily: HEAD, fontWeight: 600, color: C.green, flexShrink: 0 }}>
        {r.kind === 'discount' ? `−${money(r.discount_baht ?? 0)} ฿` : 'ของรางวัล'}
      </span>
    </div>
  );
}
