// settings.legal_docs (Legal page / "อ่านฉบับเต็ม": terms + privacy notice, TH/EN/中文, version, effective date) and
// settings.receipt (issuer on the receipt PDF, VAT) — migration 004, docs/11 C9 / C2. Not in the design: below the
// back-office numbers. Edits join the page's "เผยแพร่การเปลี่ยนแปลง" (one PUT /admin/settings, all or nothing, history).
// The shipped texts are placeholders: this page never writes legal wording itself; "ยังเป็นข้อความตัวอย่าง" stays
// ticked until the legal team's text is pasted in (the server refuses to untick it while the placeholder text is there).
import { useState, type CSSProperties } from 'react';
import type { Lang, LegalDocId, LegalDocSetting, LegalDocsSetting, ReceiptSetting } from '@bcq/shared';
import { C, RADIUS } from '../_shared/ui';
import { Card, Field, buttonStyle, inputStyle } from '../_shared/kit';
import { NumField, WarnSlot, check, checkRow, h3, note } from './fields';

const DOC_TH: Record<LegalDocId, string> = { terms: 'ข้อตกลงการใช้งาน', privacy: 'นโยบายความเป็นส่วนตัว (PDPA)' };
const LANG_TAB: Record<Lang, string> = { th: 'ไทย', en: 'English', zh: '中文' };
const LANGS: Lang[] = ['th', 'en', 'zh'];
/** the texts migration 004 ships (same test as the server) */
const PLACEHOLDER = /^\s*\[(ข้อความตัวอย่าง|Placeholder|占位文本)\]/;

const area: CSSProperties = { ...inputStyle, height: 'auto', padding: '8px 12px', resize: 'vertical' };
const tab = (on: boolean): CSSProperties => ({
  ...buttonStyle(on ? 'primary' : 'secondary', 'sm'),
  borderRadius: RADIUS.pill,
});

export function LegalReceiptSection({
  legal,
  receipt,
  onLegal,
  onReceipt,
}: {
  legal: LegalDocsSetting | undefined;
  receipt: ReceiptSetting | undefined;
  onLegal: (v: LegalDocsSetting) => void;
  onReceipt: (v: ReceiptSetting) => void;
}) {
  return (
    <Card title="เอกสารทางกฎหมายและใบเสร็จ">
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))',
          gap: '16px 32px',
          alignItems: 'start',
        }}
      >
        {legal ? (
          <LegalEditor legal={legal} onChange={onLegal} />
        ) : (
          <Missing what="ข้อตกลงและนโยบายความเป็นส่วนตัว (legal_docs)" />
        )}
        {receipt ? <ReceiptEditor r={receipt} onChange={onReceipt} /> : <Missing what="ผู้ออกใบเสร็จ (receipt)" />}
      </div>
    </Card>
  );
}

function Missing({ what }: { what: string }) {
  return <div style={note}>ฐานข้อมูลยังไม่มีค่า {what} ให้ผู้ดูแลเซิร์ฟเวอร์รัน migration 004 ก่อน</div>;
}

function LegalEditor({ legal, onChange }: { legal: LegalDocsSetting; onChange: (v: LegalDocsSetting) => void }) {
  const [doc, setDoc] = useState<LegalDocId>('terms');
  const [lang, setLang] = useState<Lang>('th');
  const d = legal[doc];
  const set = (patch: Partial<LegalDocSetting>) => onChange({ ...legal, [doc]: { ...d, ...patch } });
  const setText = (k: 'title' | 'body', text: string) => {
    const next = { ...d[k] };
    if (text === '' && lang !== 'th') delete next[lang];
    else next[lang] = text;
    set({ [k]: next });
  };
  const stillPlaceholder = LANGS.some((l) => PLACEHOLDER.test(d.body?.[l] ?? ''));
  const final = d.placeholder === false;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
      <h3 style={h3}>ข้อตกลงและนโยบายความเป็นส่วนตัว (ฉบับเต็ม)</h3>
      <div role="tablist" aria-label="เอกสาร" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {(['terms', 'privacy'] as LegalDocId[]).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={doc === k}
            onClick={() => setDoc(k)}
            style={tab(doc === k)}
          >
            {DOC_TH[k]}
            {legal[k].placeholder !== false ? ' ตัวอย่าง' : ''}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <Field label="เวอร์ชัน">
          <input
            value={d.version}
            maxLength={40}
            onChange={(e) => set({ version: e.target.value })}
            style={{ ...inputStyle, width: 160 }}
          />
        </Field>
        <Field label="มีผลตั้งแต่">
          <input
            type="date"
            value={d.effective_date}
            onChange={(e) => set({ effective_date: e.target.value })}
            aria-invalid={!/^\d{4}-\d{2}-\d{2}$/.test(d.effective_date) || undefined}
            style={{ ...inputStyle, width: 170 }}
          />
        </Field>
      </div>
      <label style={checkRow}>
        <input
          type="checkbox"
          checked={!final}
          onChange={(e) => set({ placeholder: e.target.checked })}
          style={check}
        />
        ยังเป็นข้อความตัวอย่าง (รอฝ่ายกฎหมาย หน้าผู้เล่นแสดงป้ายบอก)
      </label>
      <WarnSlot
        lines={2}
        msg={
          final && stillPlaceholder
            ? 'ยังมีข้อความตัวอย่างอยู่ ใส่ข้อความจากฝ่ายกฎหมายให้ครบก่อน หรือติ๊ก "ยังเป็นข้อความตัวอย่าง" ไว้ (เผยแพร่ไม่ได้)'
            : null
        }
      />
      <div role="tablist" aria-label="ภาษา" style={{ display: 'flex', gap: 8 }}>
        {LANGS.map((l) => (
          <button
            key={l}
            type="button"
            role="tab"
            aria-selected={lang === l}
            onClick={() => setLang(l)}
            style={tab(lang === l)}
          >
            {l === 'zh' ? <span lang="zh-Hans">{LANG_TAB[l]}</span> : LANG_TAB[l]}
          </button>
        ))}
      </div>
      <Field label={`ชื่อเอกสาร (${LANG_TAB[lang]})`}>
        <input
          value={d.title?.[lang] ?? ''}
          maxLength={160}
          lang={lang === 'zh' ? 'zh-Hans' : lang}
          onChange={(e) => setText('title', e.target.value)}
          aria-invalid={(lang === 'th' && !d.title?.th?.trim()) || undefined}
          style={inputStyle}
        />
      </Field>
      <Field label={`ข้อความเต็ม (${LANG_TAB[lang]}) แบ่งย่อหน้าด้วยบรรทัดว่าง`}>
        <textarea
          value={d.body?.[lang] ?? ''}
          rows={10}
          maxLength={60_000}
          lang={lang === 'zh' ? 'zh-Hans' : lang}
          onChange={(e) => setText('body', e.target.value)}
          aria-invalid={(lang === 'th' && !d.body?.th?.trim()) || undefined}
          style={area}
        />
      </Field>
      <div style={note}>ภาษาไทยต้องมีเสมอ ภาษาที่เว้นว่างจะแสดงภาษาสำรองแทน เปลี่ยนข้อความแล้วควรเปลี่ยนเวอร์ชันและวันที่มีผลด้วย</div>
    </div>
  );
}

function ReceiptEditor({ r, onChange }: { r: ReceiptSetting; onChange: (v: ReceiptSetting) => void }) {
  const set = (patch: Partial<ReceiptSetting>) => onChange({ ...r, ...patch });
  const taxOk = r.issuer_tax_id === '' || /^\d{13}$/.test(r.issuer_tax_id);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
      <h3 style={h3}>ผู้ออกใบเสร็จ (PDF ในประวัติรอบ)</h3>
      <Field label="ชื่อผู้ออกใบเสร็จ">
        <input
          value={r.issuer_name}
          maxLength={200}
          onChange={(e) => set({ issuer_name: e.target.value })}
          aria-invalid={!r.issuer_name.trim() || undefined}
          style={inputStyle}
        />
      </Field>
      <Field label="ที่อยู่ (หลายบรรทัดได้)">
        <textarea
          value={r.issuer_address}
          rows={3}
          maxLength={500}
          onChange={(e) => set({ issuer_address: e.target.value })}
          style={area}
        />
      </Field>
      <Field label="เลขประจำตัวผู้เสียภาษี (13 หลัก เว้นว่าง = ไม่พิมพ์)">
        <input
          value={r.issuer_tax_id}
          inputMode="numeric"
          maxLength={13}
          onChange={(e) => set({ issuer_tax_id: e.target.value.replace(/[\s-]/g, '') })}
          aria-invalid={!taxOk || undefined}
          style={{
            ...inputStyle,
            width: 200,
            fontVariantNumeric: 'tabular-nums',
            ...(taxOk ? null : { borderColor: C.danger }),
          }}
        />
      </Field>
      <label style={checkRow}>
        <input
          type="checkbox"
          checked={r.vat_registered}
          onChange={(e) => set({ vat_registered: e.target.checked })}
          style={check}
        />
        จดทะเบียน VAT (ใบเสร็จแสดง VAT ที่รวมในราคา)
      </label>
      <Field label="อัตรา VAT (%)">
        <NumField
          label="อัตรา VAT (%)"
          value={r.vat_rate_pct}
          onChange={(n) => set({ vat_rate_pct: n ?? NaN })}
          style={{ width: 120, height: 42 }}
        />
      </Field>
      <WarnSlot msg={r.vat_registered && !r.issuer_tax_id ? 'จดทะเบียน VAT ต้องใส่เลขประจำตัวผู้เสียภาษี' : null} />
      <Field label="ข้อความท้ายใบเสร็จ (ถ้ามี)">
        <input
          value={r.footer_note}
          maxLength={300}
          onChange={(e) => set({ footer_note: e.target.value })}
          style={inputStyle}
        />
      </Field>
      <label style={checkRow}>
        <input
          type="checkbox"
          checked={r.placeholder !== false}
          onChange={(e) => set({ placeholder: e.target.checked })}
          style={check}
        />
        ยังเป็นค่าตัวอย่าง (รอฝ่ายการเงินยืนยัน ใบเสร็จพิมพ์บรรทัดแจ้ง)
      </label>
      <div style={note}>ยังไม่จดทะเบียน VAT = ใบเสร็จระบุว่าไม่ใช่ใบกำกับภาษี มีผลกับใบเสร็จที่เปิดหลังเผยแพร่ (รวมของรอบเก่า)</div>
    </div>
  );
}
