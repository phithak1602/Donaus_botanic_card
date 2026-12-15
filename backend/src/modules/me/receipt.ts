// Receipt PDF (Thai) for the player's own paid order: GET /me/runs/:id/receipt.pdf (RunHistory).
// Issuer and VAT wording come from settings.receipt (finance still has to confirm them, docs/11 C2): until
// vat_registered is set the receipt says it is not a tax invoice.
import type { OrderKind, PayMethod, ReceiptSetting } from '@bcq/shared';
import type { OrderExtra, OrderRow } from '../orders/service';
import { PdfPage } from './pdf';

export interface ReceiptData {
  order: OrderRow & { refunded_amount: number | string; refunded_at: Date | null };
  extra: OrderExtra;
  buyerNickname: string;
  groupName: string | null;
  issuer: ReceiptSetting;
  tz: string;
}

const KIND: Record<OrderKind, string> = { solo: 'เล่นคนเดียว', team: 'ทีม', school: 'โรงเรียน' };
const MODE = { easy: 'ง่าย', medium: 'ปานกลาง', hard: 'ยาก' } as const;
const METHOD: Record<PayMethod, string> = {
  promptpay: 'พร้อมเพย์ (PromptPay)',
  card: 'บัตรเครดิต/เดบิต',
  invoice: 'ใบแจ้งหนี้ (โอนเงิน)',
  free: 'ไม่มีค่าใช้จ่าย (ช่วงเล่นฟรี)',
};

const baht = (n: number) =>
  new Intl.NumberFormat('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const thaiDate = (d: Date, tz: string) =>
  new Intl.DateTimeFormat('th-TH', {
    timeZone: tz,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);

const INK = '#1B3B2B';
const MUTED = '#55685C';
const LINE = '#CFC6B4';

export function receiptPdf(r: ReceiptData): Buffer {
  const o = r.order;
  const p = new PdfPage();
  const L = 56;
  const R = p.width - 56;
  let y = 70;

  // header
  p.text(L, y, r.issuer.issuer_name, { size: 15, bold: true, color: INK });
  y += 18;
  if (r.issuer.issuer_address) {
    for (const line of r.issuer.issuer_address.split('\n')) {
      p.text(L, y, line, { size: 11, color: MUTED });
      y += 15;
    }
  }
  if (r.issuer.issuer_tax_id) {
    p.text(L, y, `เลขประจำตัวผู้เสียภาษี ${r.issuer.issuer_tax_id}`, { size: 11, color: MUTED });
    y += 15;
  }
  p.text(R, 70, 'ใบเสร็จรับเงิน', { size: 24, bold: true, color: INK, align: 'right' });
  p.text(R, 92, 'Receipt, Botanic Card Quest', { size: 11, color: MUTED, align: 'right' });
  y = Math.max(y, 104) + 14;
  p.line(L, y, R, y, 1.5, INK);
  y += 26;

  // order facts
  const facts: [string, string][] = [
    ['เลขที่', o.order_code],
    ['วันที่ชำระ', `${thaiDate(new Date(o.paid_at!), r.tz)} น.`],
    ['ผู้ชำระ', r.extra.org ? r.extra.org : r.buyerNickname],
  ];
  if (r.extra.tax_id) facts.push(['เลขประจำตัวผู้เสียภาษีผู้ซื้อ', r.extra.tax_id]);
  facts.push(['ชำระด้วย', METHOD[o.method] ?? o.method]);
  for (const [k, v] of facts) {
    p.text(L, y, k, { size: 12, color: MUTED });
    p.text(L + 170, y, v, { size: 12, color: INK, bold: true });
    y += 20;
  }
  y += 12;

  // item table
  const cQty = R - 200;
  const cEach = R - 100;
  p.rect(L, y - 15, R - L, 24, { fill: '#F2EEE3' });
  p.text(L + 8, y, 'รายการ', { size: 12, bold: true, color: INK });
  p.text(cQty, y, 'จำนวน', { size: 12, bold: true, color: INK, align: 'right' });
  p.text(cEach, y, 'ราคาต่อที่', { size: 12, bold: true, color: INK, align: 'right' });
  p.text(R - 8, y, 'รวม (บาท)', { size: 12, bold: true, color: INK, align: 'right' });
  y += 28;
  const seats = Number(o.seats);
  const amount = Number(o.amount);
  p.text(L + 8, y, 'ค่าเล่นเกม Botanic Card Quest', { size: 12, color: INK });
  p.text(cQty, y, `${seats} ที่`, { size: 12, color: INK, align: 'right' });
  p.text(cEach, y, baht(Number(o.price_each)), { size: 12, color: INK, align: 'right' });
  p.text(R - 8, y, baht(amount), { size: 12, color: INK, align: 'right' });
  y += 17;
  p.text(L + 8, y, `${KIND[o.kind]} โหมด${MODE[o.play_mode]}`, { size: 11, color: MUTED });
  if (r.groupName) {
    y += 16;
    p.text(L + 8, y, `ชื่อ${o.kind === 'school' ? 'โรงเรียน' : 'ทีม'}: ${r.groupName}`, { size: 11, color: MUTED });
  }
  y += 16;
  p.line(L, y, R, y, 0.8, LINE);
  y += 24;

  // totals
  const total = (label: string, value: string, bold = false, color = INK) => {
    p.text(cEach, y, label, { size: bold ? 14 : 12, bold, color, align: 'right' });
    p.text(R - 8, y, value, { size: bold ? 14 : 12, bold, color, align: 'right' });
    y += bold ? 24 : 19;
  };
  if (r.issuer.vat_registered) {
    const rate = Number(r.issuer.vat_rate_pct) || 0;
    const before = Math.round((amount * 100 * 100) / (100 + rate)) / 100;
    total('มูลค่าก่อนภาษี', baht(before));
    total(`ภาษีมูลค่าเพิ่ม ${rate}%`, baht(Math.round((amount - before) * 100) / 100));
  }
  total('ยอดชำระ', `${baht(amount)} บาท`, true);
  const refunded = Number(o.refunded_amount ?? 0);
  if (refunded > 0) {
    const when = o.refunded_at ? ` (${thaiDate(new Date(o.refunded_at), r.tz)} น.)` : '';
    total(`คืนเงินแล้ว${when}`, `−${baht(refunded)} บาท`, false, '#C8553D');
  }
  y += 18;

  // notes
  const notes: string[] = [];
  notes.push(r.issuer.vat_registered ? `ราคานี้รวมภาษีมูลค่าเพิ่ม ${r.issuer.vat_rate_pct}% แล้ว` : 'ใบเสร็จนี้ไม่ใช่ใบกำกับภาษี');
  notes.push('สิทธิ์เล่นใช้ได้วันที่ซื้อจนถึงเวลาปิดสวน');
  if (r.issuer.footer_note) notes.push(...r.issuer.footer_note.split('\n'));
  for (const n of notes) {
    p.text(L, y, n, { size: 11, color: MUTED });
    y += 16;
  }
  if (r.issuer.placeholder) {
    y += 6;
    p.text(L, y, '[ตัวอย่าง] รายละเอียดผู้ออกใบเสร็จรอข้อมูลจากฝ่ายการเงิน', { size: 11, color: '#C8553D' });
  }
  p.text(p.width / 2, p.height - 50, 'ขอบคุณที่ร่วมสำรวจสวนกับเรา', { size: 12, color: MUTED, align: 'center' });
  return p.toBuffer({ title: `ใบเสร็จ ${o.order_code}` });
}
