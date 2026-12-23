// ShopConfirm (/shop/confirm/:token) · design: handoff/design/screens/ShopConfirm.dc.html (docs/02 §8, 04 §8, 08).
// GET /shop/redemptions/:token (full token from the QR or the typed short code) → customer nickname, GP on the QR
// and the most baht it is worth, with a "ใช้ได้อีก m:ss" countdown. Staff type the bill; the page shows live what
// the rules allow (discount = min(QR baht, ⌊bill × max_percent_of_bill %⌋), whole baht) and what the customer
// pays; POST …/confirm {bill_amount, discount_baht} deducts only the GP for that discount (the rest stays with the
// customer: "หัก X GP คืนลูกค้า Y GP"). The server checks everything again. Item rewards (kind item) use the same
// page without a bill. A QR that cannot be used (expired / used / cancelled / not found) shows ShopError here.
// The design's three bill buttons (40 / 120 / 250, sample values) are one bill field of the same size: a real bill
// is any amount.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { ShopConfirmResponse, ShopRedemptionView } from '@bcq/shared';
import { bahtToGp } from '@bcq/shared';
import { VISUAL_MODE } from '@/app/env';
import { isApiError, useFixtures } from '@/api/client';
import { usePublicSettings } from '@/api/settings';
import { useShopConfirm, useShopRedemption } from '@/api/shop';
import { RequireShop, useShopSessionExpired } from '../_shared/RequireShop';
import { BackHeader, C, HEAD, HitArea, btnGreen, errorText, money, num, pageStyle, useShopPage } from '../_shared/ui';
import { ERROR_KIND, ShopError } from './ShopError';

export default function ShopConfirmPage() {
  useShopPage('ยืนยันส่วนลด');
  return <RequireShop>{() => <ShopConfirm />}</RequireShop>;
}

function ShopConfirm() {
  const { token } = useParams();
  const q = useShopRedemption(token);
  useShopSessionExpired(q.error);
  const errKind = isApiError(q.error) ? ERROR_KIND[q.error.code] : undefined;
  if (errKind) return <ShopError kind={errKind} />;
  if (q.isError)
    return (
      <div style={pageStyle}>
        <BackHeader to="/shop/scan" title="ยืนยันส่วนลด" icon={20} />
        <div role="alert" style={{ color: C.danger, fontSize: 16, fontWeight: 600 }}>
          {errorText(q.error)}
        </div>
        <button type="button" onClick={() => q.refetch()} style={{ ...btnGreen, marginTop: 'auto' }}>
          ลองใหม่
        </button>
      </div>
    );
  if (q.isPending)
    return (
      <div style={pageStyle} aria-busy="true">
        <BackHeader to="/shop/scan" title="ยืนยันส่วนลด" icon={20} />
        <div role="status" style={{ fontSize: 16, color: C.muted }}>
          กำลังตรวจ QR…
        </div>
      </div>
    );
  return <Confirm key={q.data.token} v={q.data} loadedAt={q.dataUpdatedAt} />;
}

/** m:ss left on the QR (server's seconds_left counted down on this device; frozen in visual mode). */
function useSecondsLeft(seconds: number, loadedAt: number, stop: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (VISUAL_MODE || stop) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [stop]);
  if (VISUAL_MODE) return seconds;
  return Math.max(0, seconds - Math.floor((now - loadedAt) / 1000));
}

const mss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** "120", "92.5" → number (baht, at most 2 decimals, > 0) or null. */
function parseBill(s: string): number | null {
  const t = s.replace(/,/g, '').trim();
  if (!/^\d{1,7}(\.\d{0,2})?$/.test(t)) return null;
  const n = Number(t);
  return n > 0 ? n : null;
}

function Confirm({ v, loadedAt }: { v: ShopRedemptionView; loadedAt: number }) {
  const demo = useFixtures();
  const confirm = useShopConfirm();
  useShopSessionExpired(confirm.error);
  const settings = usePublicSettings().data;
  // ?fixture=design shows the design's state (bill 120)
  const [billText, setBillText] = useState(demo && v.kind === 'discount' ? '120' : '');
  const [done, setDone] = useState<ShopConfirmResponse | null>(null);
  const left = useSecondsLeft(v.seconds_left, loadedAt, !!done || confirm.isPending);

  const confirmErrKind = isApiError(confirm.error) ? ERROR_KIND[confirm.error.code] : undefined;
  if (done) return <Done r={done} />;
  if (confirmErrKind) return <ShopError kind={confirmErrKind} />;
  if (left <= 0 && !confirm.isPending) return <ShopError kind="expired" />;

  const isItem = v.kind === 'item';
  const pct = v.max_percent_of_bill;
  const halfWords = pct === 50 ? 'ไม่เกินครึ่งบิล' : `ไม่เกิน ${pct}% ของบิล`;

  // discount the rules allow for this bill (display; the server checks again)
  const bill = parseBill(billText);
  const maxBaht = v.max_baht ?? 0;
  const disc = bill == null ? 0 : Math.min(maxBaht, Math.floor((Math.round(bill * 100) * pct) / 10000));
  const usedGp = bahtToGp(disc, v.rate);
  const minGp = v.min_gp ?? settings?.redeem?.min_gp ?? null;
  const minBaht = minGp == null ? 1 : Math.max(1, Math.ceil((minGp * v.rate.baht) / v.rate.gp));
  const minBill = Math.ceil((minBaht * 100) / pct);
  const tooSmall = bill != null && (disc < 1 || (minGp != null && usedGp < minGp));
  const pay = bill == null ? null : Math.round((bill - disc) * 100) / 100;

  let note: string;
  if (isItem) note = `หัก ${num(v.gp)} GP จากกระเป๋าลูกค้า ตัดสต็อก 1 ชิ้น`;
  else if (bill == null) note = 'ใส่ยอดบิลเพื่อคำนวณส่วนลด';
  else if (tooSmall)
    note = `ส่วนลดต้องอย่างน้อย ${money(minBaht)} บาท${minGp != null ? ` (${num(minGp)} GP)` : ''} บิลต้องอย่างน้อย ${money(minBill)} บาท`;
  else if (usedGp < v.gp) note = `หัก ${num(usedGp)} GP คืนลูกค้า ${num(v.gp - usedGp)} GP`;
  else note = `หัก ${num(v.gp)} GP จากกระเป๋าลูกค้า`;

  let err = '';
  if (confirm.error) {
    const e = confirm.error;
    const d = isApiError(e) ? ((e.details ?? {}) as { max_baht?: number; min_gp?: number; min_baht?: number }) : {};
    if (isApiError(e, 'REDEEM_OVER_BILL')) err = `ส่วนลด${halfWords} บิลนี้ลดได้สูงสุด ${money(d.max_baht ?? 0)} บาท`;
    else if (isApiError(e, 'REDEEM_MIN'))
      err = `ส่วนลดต่ำกว่าขั้นต่ำ${d.min_gp ? ` ${num(d.min_gp)} GP` : ''}${d.min_baht ? ` (${money(d.min_baht)} บาท)` : ''}`;
    else err = errorText(e);
  }

  const canConfirm = !confirm.isPending && (isItem || (bill != null && !tooSmall));

  function submit() {
    if (!canConfirm) return;
    confirm.mutate(
      { token: v.token, body: isItem ? {} : { bill_amount: bill!, discount_baht: disc } },
      { onSuccess: (r) => setDone(r) },
    );
  }

  // line heights below reproduce the design's box sizes (its screenshot used other font metrics)
  const row = { display: 'flex', justifyContent: 'space-between', gap: 8 } as const;
  const filled = bill != null;

  return (
    <div style={pageStyle}>
      <BackHeader to="/shop/scan" title={isItem ? 'ยืนยันแลกของรางวัล' : 'ยืนยันส่วนลด'} icon={20} />

      <div
        style={{
          background: C.okBg,
          borderRadius: 16,
          padding: '14px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
        }}
      >
        <div style={{ fontSize: 14, lineHeight: 1.6, color: C.label }}>
          QR ถูกต้อง ใช้ได้อีก <span aria-live="off">{mss(left)}</span>
        </div>
        <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 18, lineHeight: '31px' }}>{v.nickname}</div>
        <div style={{ fontSize: 16, lineHeight: 1.6 }}>
          {isItem
            ? `แลก ${v.reward?.name.th ?? 'ของรางวัล'} ใช้ ${num(v.gp)} GP`
            : `ใช้ ${num(v.gp)} GP ลดได้สูงสุด ${money(maxBaht)} บาท`}
        </div>
      </div>

      {isItem ? null : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label htmlFor="bill" style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 16, lineHeight: '24px' }}>
            ยอดบิลก่อนลด (บาท)
          </label>
          <input
            id="bill"
            inputMode="decimal"
            autoComplete="off"
            autoFocus={!demo}
            placeholder="0"
            value={billText}
            onChange={(e) => setBillText(e.target.value.replace(/[^\d.,]/g, ''))}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            aria-invalid={billText !== '' && bill == null ? true : undefined}
            style={{
              width: '100%',
              height: 56,
              boxSizing: 'border-box',
              padding: '0 12px',
              borderRadius: 12,
              border: `2px solid ${filled ? C.green : C.line}`,
              background: filled ? C.okBg : '#FFFFFF',
              fontFamily: HEAD,
              fontWeight: 700,
              fontSize: 20,
              color: C.ink,
              textAlign: 'center',
            }}
          />
        </div>
      )}

      <div
        aria-live="polite"
        style={{
          border: `1px solid ${C.line}`,
          borderRadius: 16,
          padding: '14px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          fontSize: 16,
        }}
      >
        {isItem ? (
          <>
            <div style={{ ...row, lineHeight: '25px' }}>
              <span>ของรางวัล</span>
              <span style={{ textAlign: 'right' }}>{v.reward?.name.th ?? ''}</span>
            </div>
            <div style={{ ...row, lineHeight: '23px' }}>
              {v.reward?.kind === 'tree' ? (
                <span>{`ส่งต้นไม้ 1 ต้น หัก ${num(v.gp)} GP`}</span>
              ) : (
                <>
                  <span>คงเหลือในสต็อก</span>
                  <span>{v.reward?.stock == null ? 'ไม่จำกัด' : `${num(v.reward.stock)} ชิ้น`}</span>
                </>
              )}
            </div>
            <div
              style={{
                ...row,
                borderTop: `1px dashed ${C.field}`,
                paddingTop: 8,
                fontFamily: HEAD,
                fontWeight: 700,
                fontSize: 22,
                lineHeight: '40px',
              }}
            >
              <span>หัก GP</span>
              <span>{num(v.gp)} GP</span>
            </div>
          </>
        ) : (
          <>
            <div style={{ ...row, lineHeight: '25px' }}>
              <span>ยอดบิล</span>
              <span>{bill == null ? '–' : money(bill)} บาท</span>
            </div>
            <div style={{ ...row, lineHeight: '23px' }}>
              <span>ส่วนลด ({halfWords})</span>
              <span style={{ color: C.green, fontWeight: 600 }}>−{bill == null ? '–' : money(disc)} บาท</span>
            </div>
            <div
              style={{
                ...row,
                borderTop: `1px dashed ${C.field}`,
                paddingTop: 8,
                fontFamily: HEAD,
                fontWeight: 700,
                fontSize: 22,
                lineHeight: '40px',
              }}
            >
              <span>ลูกค้าจ่าย</span>
              <span>{pay == null ? '–' : money(pay)} บาท</span>
            </div>
          </>
        )}
        <div style={{ fontSize: 14, lineHeight: 1.6, color: tooSmall ? C.danger : C.muted }}>{note}</div>
      </div>

      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {err ? (
          <div role="alert" style={{ color: C.danger, fontSize: 16, fontWeight: 600, textAlign: 'center' }}>
            {err}
          </div>
        ) : null}
        <button
          type="button"
          onClick={submit}
          disabled={!canConfirm}
          style={{
            ...btnGreen,
            height: 56,
            borderRadius: 16,
            fontSize: 17,
            opacity: canConfirm ? 1 : 0.5,
            cursor: canConfirm ? 'pointer' : 'not-allowed',
          }}
        >
          {confirm.isPending ? 'กำลังหัก GP…' : 'ยืนยันและหัก GP'}
        </button>
        <Link
          to="/shop/scan"
          style={{
            position: 'relative',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            height: 46,
            color: C.danger,
            fontFamily: HEAD,
            fontWeight: 600,
            fontSize: 16,
          }}
        >
          {isItem ? 'ยกเลิก ลูกค้าไม่แลกของ' : 'ยกเลิก ลูกค้าไม่ใช้ส่วนลด'}
          <HitArea y={1} />
        </Link>
      </div>
    </div>
  );
}

/** After the confirm: what to give the customer. */
function Done({ r }: { r: ShopConfirmResponse }) {
  const isItem = r.kind === 'item';
  const row = { display: 'flex', justifyContent: 'space-between', gap: 8 } as const;
  return (
    <div style={pageStyle}>
      <BackHeader to="/shop/scan" title={isItem ? 'แลกของรางวัลแล้ว' : 'ใช้ส่วนลดแล้ว'} icon={20} />
      <div
        role="status"
        style={{
          background: C.okBg,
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
            background: C.green,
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
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <span style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 20 }}>หัก GP สำเร็จ</span>
        <span style={{ fontSize: 16 }}>
          {r.nickname} หัก {num(r.gp_used)} GP{r.gp_returned > 0 ? ` คืนลูกค้า ${num(r.gp_returned)} GP` : ''}
        </span>
      </div>
      <div
        style={{
          border: `1px solid ${C.line}`,
          borderRadius: 16,
          padding: '14px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          fontSize: 16,
        }}
      >
        {isItem ? (
          <div style={{ ...row, fontFamily: HEAD, fontWeight: 700, fontSize: 22 }}>
            <span>ให้ของรางวัล</span>
            <span style={{ textAlign: 'right' }}>{r.reward?.name.th ?? ''}</span>
          </div>
        ) : (
          <>
            <div style={row}>
              <span>ยอดบิล</span>
              <span>{money(r.bill_amount ?? 0)} บาท</span>
            </div>
            <div style={row}>
              <span>ส่วนลด</span>
              <span style={{ color: C.green, fontWeight: 600 }}>−{money(r.discount_baht ?? 0)} บาท</span>
            </div>
            <div
              style={{
                ...row,
                borderTop: `1px dashed ${C.field}`,
                paddingTop: 8,
                fontFamily: HEAD,
                fontWeight: 700,
                fontSize: 22,
              }}
            >
              <span>ลูกค้าจ่าย</span>
              <span>{money(r.pay_amount ?? 0)} บาท</span>
            </div>
          </>
        )}
      </div>
      <Link to="/shop/scan" style={{ ...btnGreen, marginTop: 'auto' }}>
        สแกนลูกค้าถัดไป
      </Link>
    </div>
  );
}
