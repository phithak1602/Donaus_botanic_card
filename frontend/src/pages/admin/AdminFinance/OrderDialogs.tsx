// AdminFinance dialogs: one order (buyer, payment, school invoice + "รับชำระแล้ว", runs of the order, refunds made)
// and the refund form (full, or unused group seats; outage when someone already checked in; reason required).
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { AdminOrderRow } from '@bcq/shared';
import { useAdminOrder, useInvoicePaid, useRefund } from '@/api/adminFinance';
import { isApiError } from '@/api/client';
import { Dialog, DialogActions } from '../_shared/Dialog';
import { C, NUM, T, W, errorText, thaiDate } from '../_shared/ui';
import { Button, Field, LoadError, Pill, SkeletonRows, inputStyle } from '../_shared/kit';
import { METHOD_TH, STATUS_PILL, bkkDate, bkkTime, buyerName, fmt, money, orderKind } from './format';

const RUN_TH = { active: 'กำลังเล่น', completed: 'ครบ 10 สถานี', expired: 'หมดเวลา', refunded: 'คืนเงินแล้ว' } as const;

function refundError(e: unknown): string {
  if (isApiError(e, 'ALREADY_CHECKED_IN')) return 'มีผู้เล่นเช็กอินแล้ว คืนเต็มจำนวนได้เฉพาะกรณีระบบล่มจนเล่นไม่ได้ (ติ๊ก "ระบบล่ม")';
  if (isApiError(e, 'NO_UNUSED_SEATS')) return 'ไม่มีที่นั่งที่ยังไม่ได้ใช้ให้คืน';
  if (isApiError(e, 'SEATS_OUT_OF_RANGE')) return 'จำนวนที่นั่งเกินที่นั่งที่ยังไม่ได้ใช้';
  if (isApiError(e, 'NOT_REFUNDABLE')) return 'คำสั่งซื้อนี้คืนเงินไม่ได้ (ยังไม่ชำระ หรือคืนครบแล้ว)';
  if (isApiError(e, 'PAYMENT_GATEWAY_ERROR')) return 'ผู้ให้บริการชำระเงินไม่ตอบรับ ยังไม่มีการคืนเงิน ลองใหม่อีกครั้ง';
  if (isApiError(e, 'NOT_INVOICED')) return 'คำสั่งซื้อนี้ไม่ได้รอชำระตามใบแจ้งหนี้';
  return errorText(e);
}

const sub: CSSProperties = { margin: 0, fontWeight: W.strong, fontSize: T.md, lineHeight: 1.6, color: C.ink };
const group: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  borderTop: `1px solid ${C.rowLine}`,
  paddingTop: 10,
};
const errLine: CSSProperties = {
  minHeight: 23,
  color: C.danger,
  fontSize: T.sm,
  fontWeight: W.strong,
  lineHeight: 1.6,
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: 8, fontSize: T.sm, lineHeight: 1.6, ...NUM }}>
      <span style={{ color: C.muted }}>{label}</span>
      <span>{children}</span>
    </div>
  );
}

export function OrderDialog({
  id,
  onClose,
  onRefund,
  onToast,
}: {
  id: number | null;
  onClose: () => void;
  onRefund: (o: AdminOrderRow) => void;
  onToast: (kind: 'ok' | 'err', text: string) => void;
}) {
  const q = useAdminOrder(id);
  const paid = useInvoicePaid();
  const [ref, setRef] = useState('');
  useEffect(() => {
    setRef('');
    paid.reset();
  }, [id]);
  const o = q.data;
  const canRefund =
    o &&
    (o.status === 'paid' || o.status === 'partially_refunded') &&
    (o.can_refund_full || o.refundable_seats > 0 || o.refunded_amount < o.amount);

  return (
    <Dialog
      open={id != null}
      onClose={onClose}
      title={o ? `คำสั่งซื้อ ${o.order_code}` : 'คำสั่งซื้อ'}
      labelledBy="fin-order-title"
    >
      {!o ? (
        q.isError ? (
          <LoadError error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} />
        ) : (
          <SkeletonRows rows={7} label="กำลังโหลดคำสั่งซื้อ" />
        )
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '62vh', overflowY: 'auto' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <Row label="สถานะ">
              <Pill tone={STATUS_PILL[o.status][1]}>{STATUS_PILL[o.status][0]}</Pill>
              {o.refunded_amount > 0 ? ` คืนแล้ว ${money(o.refunded_amount)} บาท` : ''}
            </Row>
            <Row label="ผู้ซื้อ">
              {o.buyer.nickname} {o.buyer.phone_masked}
            </Row>
            {o.group_name ? <Row label={o.kind === 'school' ? 'โรงเรียน' : 'ชื่อทีม'}>{o.group_name}</Row> : null}
            <Row label="ประเภท">
              {orderKind(o)} {money(o.price_each)} บาท/ที่นั่ง
            </Row>
            <Row label="ยอด">
              <b style={{ fontWeight: W.strong }}>{money(o.amount)} บาท</b> {METHOD_TH[o.method]}
            </Row>
            <Row label="สั่งซื้อ">
              {thaiDate(bkkDate(o.created_at))} {bkkTime(o.created_at)}
            </Row>
            {o.paid_at ? (
              <Row label="ชำระ">
                {thaiDate(bkkDate(o.paid_at))} {bkkTime(o.paid_at)}
                {o.gateway_ref ? ` อ้างอิง ${o.gateway_ref}` : ''}
              </Row>
            ) : null}
            {o.group ? (
              <Row label="กลุ่ม">
                รหัส {o.group.join_code} เข้าร่วม {fmt(o.group.members)}/{fmt(o.group.seats)} ที่นั่ง
              </Row>
            ) : null}
          </div>
          {o.invoice ? (
            <div style={group}>
              <h3 style={sub}>ใบแจ้งหนี้</h3>
              <Row label="หน่วยงาน">{o.invoice.org ?? '–'}</Row>
              <Row label="เลขผู้เสียภาษี">{o.invoice.tax_id ?? '–'}</Row>
              <Row label="อีเมล">{o.invoice.email ?? '–'}</Row>
              <Row label="ครบกำหนด">
                {o.invoice.due_date ? thaiDate(o.invoice.due_date) : '–'}
                {o.invoice_overdue ? (
                  <Pill tone="danger" style={{ marginLeft: 8 }}>
                    เกินกำหนด
                  </Pill>
                ) : null}
              </Row>
              {o.status === 'invoiced' ? (
                <>
                  <Field label="เลขอ้างอิงการรับเงิน (ถ้ามี)" style={{ marginTop: 4 }}>
                    <input
                      aria-label="เลขอ้างอิงการรับเงิน (ถ้ามี)"
                      value={ref}
                      maxLength={100}
                      onChange={(e) => setRef(e.target.value)}
                      style={inputStyle}
                    />
                  </Field>
                  <div role={paid.isError ? 'alert' : undefined} style={errLine}>
                    {paid.isError ? refundError(paid.error) : null}
                  </div>
                  <Button
                    variant="primary"
                    busy={paid.isPending}
                    onClick={() =>
                      paid.mutate(
                        { id: o.id, body: { reference: ref.trim() || undefined } },
                        { onSuccess: () => onToast('ok', `บันทึกรับชำระ ${o.order_code} แล้ว`) },
                      )
                    }
                  >
                    บันทึกว่ารับชำระแล้ว
                  </Button>
                </>
              ) : null}
            </div>
          ) : null}
          {o.runs.length ? (
            <div style={group}>
              <h3 style={sub}>รอบเล่น ({fmt(o.runs.length)})</h3>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: T.sm, lineHeight: 1.6, ...NUM }}>
                {o.runs.slice(0, 12).map((r) => (
                  <li key={r.id}>
                    {r.nickname}
                    {r.is_buyer ? ' (ผู้ซื้อ)' : ''} {RUN_TH[r.status]} เช็กอิน {r.stations_checked_in}/10
                  </li>
                ))}
                {o.runs.length > 12 ? <li>และอีก {fmt(o.runs.length - 12)} รอบ</li> : null}
              </ul>
            </div>
          ) : null}
          {o.refunds.length ? (
            <div style={group}>
              <h3 style={sub}>การคืนเงิน</h3>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: T.sm, lineHeight: 1.6, ...NUM }}>
                {o.refunds.map((f) => (
                  <li key={f.id}>
                    {thaiDate(bkkDate(f.created_at), false)} {bkkTime(f.created_at)}{' '}
                    {f.kind === 'full' ? 'เต็มจำนวน' : `${f.seats} ที่นั่ง`} {money(f.amount)} บาท
                    {f.gp_reversed ? ` หัก ${fmt(f.gp_reversed)} GP` : ''} {f.reason} {f.staff_name}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
      <DialogActions>
        <Button onClick={onClose}>ปิด</Button>
        {o && canRefund ? (
          <Button variant="danger" onClick={() => onRefund(o)}>
            คืนเงิน
          </Button>
        ) : null}
      </DialogActions>
    </Dialog>
  );
}

export function RefundDialog({
  order,
  onClose,
  onDone,
}: {
  order: AdminOrderRow | null;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const refund = useRefund();
  const [kind, setKind] = useState<'full' | 'seats'>('full');
  const [seats, setSeats] = useState(1);
  const [outage, setOutage] = useState(false);
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [problem, setProblem] = useState('');
  useEffect(() => {
    if (!order) return;
    setKind(order.can_refund_full || order.refundable_seats === 0 ? 'full' : 'seats');
    setSeats(1);
    setOutage(false);
    setReason('');
    setReference('');
    setProblem('');
    refund.reset();
  }, [order?.id]);
  if (!order) return null;

  const left = Math.round((order.amount - order.refunded_amount) * 100) / 100;
  const amount = kind === 'full' ? left : Math.min(left, seats * order.price_each);
  const needsOutage = kind === 'full' && !order.can_refund_full;
  const manual = order.method === 'invoice';

  const submit = () => {
    if (reason.trim().length < 3) return setProblem('ต้องใส่เหตุผล (อย่างน้อย 3 ตัวอักษร)');
    if (needsOutage && !outage) return setProblem('มีผู้เล่นเช็กอินแล้ว คืนเต็มจำนวนได้เฉพาะกรณีระบบล่ม');
    if (kind === 'seats' && (seats < 1 || seats > order.refundable_seats))
      return setProblem(`คืนได้ 1–${order.refundable_seats} ที่นั่ง`);
    setProblem('');
    refund.mutate(
      {
        id: order.id,
        body: {
          kind,
          seats: kind === 'seats' ? seats : undefined,
          reason: reason.trim(),
          outage: outage || undefined,
          reference: manual ? reference.trim() || undefined : undefined,
        },
      },
      {
        onSuccess: (r) => {
          onClose();
          onDone(
            `คืนเงิน ${money(r.refund.amount)} บาท ให้ ${buyerName(order)} แล้ว${r.refund.gp_reversed ? ` หัก ${fmt(r.refund.gp_reversed)} GP` : ''}`,
          );
        },
      },
    );
  };

  const radio = (k: 'full' | 'seats', label: string, disabled: boolean) => (
    <label
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        minHeight: 36,
        fontSize: T.sm,
        lineHeight: 1.6,
        opacity: disabled ? 0.5 : 1,
        cursor: disabled ? 'not-allowed' : 'pointer',
      }}
    >
      <input
        type="radio"
        name="refund-kind"
        checked={kind === k}
        disabled={disabled}
        onChange={() => setKind(k)}
        style={{ width: 18, height: 18, accentColor: C.green }}
      />
      {label}
    </label>
  );
  const error = problem || (refund.isError ? refundError(refund.error) : '');

  return (
    <Dialog open onClose={onClose} title={`คืนเงิน ${buyerName(order)}`} labelledBy="fin-refund-title">
      <div style={{ fontSize: T.sm, lineHeight: 1.6, color: C.label, ...NUM }}>
        {order.order_code} {orderKind(order)} {METHOD_TH[order.method]} คืนได้อีก {money(left)} บาท
      </div>
      <div role="radiogroup" aria-label="แบบการคืนเงิน">
        {radio('full', 'คืนเต็มจำนวน (ปิดทุกรอบของคำสั่งซื้อนี้)', false)}
        {radio('seats', `คืนที่นั่งที่ยังไม่ได้ใช้ (เหลือ ${order.refundable_seats} ที่นั่ง)`, order.refundable_seats === 0)}
      </div>
      <div style={{ minHeight: 70 }}>
        {kind === 'seats' ? (
          <Field label="จำนวนที่นั่ง">
            <input
              type="number"
              min={1}
              max={order.refundable_seats}
              value={seats}
              onChange={(e) => setSeats(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
              style={{ ...inputStyle, width: 100, ...NUM }}
            />
          </Field>
        ) : (
          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
              fontSize: T.sm,
              lineHeight: 1.6,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={outage}
              onChange={(e) => setOutage(e.target.checked)}
              style={{ width: 18, height: 18, marginTop: 2, accentColor: C.green }}
            />
            <span>
              ระบบล่มจนเล่นไม่ได้
              {needsOutage ? <span style={{ color: C.danger }}> จำเป็น เพราะมีผู้เล่นเช็กอินแล้ว</span> : null}
            </span>
          </label>
        )}
      </div>
      <Field label="เหตุผล (บังคับ)">
        <textarea
          aria-label="เหตุผลการคืนเงิน"
          value={reason}
          maxLength={255}
          onChange={(e) => setReason(e.target.value)}
          style={{ ...inputStyle, height: 84, padding: '10px 12px', resize: 'vertical' }}
        />
      </Field>
      {manual ? (
        <Field label="เลขอ้างอิงการโอนคืน (ถ้ามี)">
          <input
            aria-label="เลขอ้างอิงการโอนคืน (ถ้ามี)"
            value={reference}
            maxLength={100}
            onChange={(e) => setReference(e.target.value)}
            style={inputStyle}
          />
        </Field>
      ) : null}
      <div style={{ fontSize: T.sm, lineHeight: 1.6, color: C.muted }}>
        ยอดคืน <b style={{ color: C.ink, fontWeight: W.strong, ...NUM }}>{money(amount)} บาท</b>
        {manual ? ' โอนคืนเอง (ใบแจ้งหนี้)' : ' คืนผ่านช่องทางเดิม'} GP ที่ได้จากรอบที่คืนจะถูกหักออก (ไม่ติดลบ)
      </div>
      <div role={error ? 'alert' : undefined} style={errLine}>
        {error}
      </div>
      <DialogActions>
        <Button onClick={onClose}>ยกเลิก</Button>
        <Button variant="danger" busy={refund.isPending} disabled={amount <= 0} onClick={submit} style={{ ...NUM }}>
          คืนเงิน {money(amount)} บาท
        </Button>
      </DialogActions>
    </Dialog>
  );
}
