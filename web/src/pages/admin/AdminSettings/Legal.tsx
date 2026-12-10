// settings.legal_docs (Legal page / "อ่านฉบับเต็ม": terms + privacy notice, TH/EN/中文, version, effective date) and
// settings.receipt (issuer on the receipt PDF, VAT) — migration 004, docs/11 C9 / C2. Not in the design: below the
// back-office numbers. Edits join the page's "เผยแพร่การเปลี่ยนแปลง" (one PUT /admin/settings, all or nothing, history).
// The shipped texts are placeholders: this page never writes legal wording itself; "ยังเป็นข้อความตัวอย่าง" stays
// ticked until the legal team's text is pasted in (the server refuses to untick it while the placeholder text is there).
import { useState, type CSSProperties } from 'react';
import type { Lang, LegalDocId, LegalDocSetting, LegalDocsSetting, ReceiptSetting } from '@bcq/shared';
import { C, HEAD, SANS } from '../_shared/ui';
import { NumField, Section, check, note, rowLabel } from './fields';

const DOC_TH: Record<LegalDocId, string> = { terms: 'ข้อตกลงการใช้งาน', privacy: 'นโยบายความเป็นส่วนตัว (PDPA)' };
const LANG_TAB: Record<Lang, string> = { th: 'ไทย', en: 'English', zh: '中文' };
const LANGS: Lang[] = ['th', 'en', 'zh'];
/** the texts migration 004 ships (same test as the server) */
const PLACEHOLDER = /^\s*\[(ข้อความตัวอย่าง|Placeholder|占位文本)\]/;

const box: CSSProperties = {
  height: 40,
  borderRadius: 8,
  border: `1px solid ${C.field}`,
  padding: '0 10px',
  fontSize: 14.5,
  boxSizing: 'border-box',
  fontFamily: SANS,
  color: C.ink,
  background: '#FFFFFF',
};
const area: CSSProperties = { ...box, height: 'auto', padding: '8px 10px', lineHeight: 1.6, resize: 'vertical', width: '100%' };
const label: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14, color: C.label };
const warn: CSSProperties = { fontSize: 13.5, color: C.danger, fontWeight: 600, lineHeight: 1.5 };
const tab = (on: boolean): CSSProperties => ({
  height: 36,
  padding: '0 14px',
  borderRadius: 999,
  border: `1.5px solid ${on ? C.ink : C.field}`,
  background: on ? C.ink : '#FFFFFF',
  color: on ? C.cream : C.ink,
  fontFamily: HEAD,
  fontWeight: 600,
  fontSize: 13.5,
  cursor: 'pointer',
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
    <Section title="เอกสารทางกฎหมายและใบเสร็จ" labelId="set-legal">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: '16px 32px', alignItems: 'start' }}>
        {legal ? <LegalEditor legal={legal} onChange={onLegal} /> : <Missing what="ข้อตกลงและนโยบายความเป็นส่วนตัว (legal_docs)" />}
        {receipt ? <ReceiptEditor r={receipt} onChange={onReceipt} /> : <Missing what="ผู้ออกใบเสร็จ (receipt)" />}
      </div>
    </Section>
  );
}

function Missing({ what }: { what: string }) {
  return <div style={note}>ฐานข้อมูลยังไม่มีค่า {what} · ให้ผู้ดูแลเซิร์ฟเวอร์รัน migration 004 ก่อน</div>;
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h3 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 16 }}>ข้อตกลงและนโยบายความเป็นส่วนตัว (ฉบับเต็ม)</h3>
      <div role="tablist" aria-label="เอกสาร" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {(['terms', 'privacy'] as LegalDocId[]).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={doc === k} onClick={() => setDoc(k)} style={tab(doc === k)}>
            {DOC_TH[k]}
            {legal[k].placeholder !== false ? ' · ตัวอย่าง' : ''}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <label style={label}>
          เวอร์ชัน
          <input value={d.version} maxLength={40} onChange={(e) => set({ version: e.target.value })} style={{ ...box, width: 160 }} />
        </label>
        <label style={label}>
          มีผลตั้งแต่
          <input
            type="date"
            value={d.effective_date}
            onChange={(e) => set({ effective_date: e.target.value })}
            aria-invalid={!/^\d{4}-\d{2}-\d{2}$/.test(d.effective_date) || undefined}
            style={{ ...box, width: 170 }}
          />
        </label>
      </div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14.5 }}>
        <input type="checkbox" checked={!final} onChange={(e) => set({ placeholder: e.target.checked })} style={check} />
        ยังเป็นข้อความตัวอย่าง (รอฝ่ายกฎหมาย · หน้าผู้เล่นแสดงป้ายบอก)
      </label>
      {final && stillPlaceholder ? (
        <div role="alert" style={warn}>
          ยังมีข้อความตัวอย่างอยู่ ใส่ข้อความจากฝ่ายกฎหมายให้ครบก่อน หรือติ๊ก &quot;ยังเป็นข้อความตัวอย่าง&quot; ไว้ (เผยแพร่ไม่ได้)
        </div>
      ) : null}
      <div role="tablist" aria-label="ภาษา" style={{ display: 'flex', gap: 8 }}>
        {LANGS.map((l) => (
          <button key={l} type="button" role="tab" aria-selected={lang === l} onClick={() => setLang(l)} style={tab(lang === l)}>
            {l === 'zh' ? <span lang="zh-Hans">{LANG_TAB[l]}</span> : LANG_TAB[l]}
          </button>
        ))}
      </div>
      <label style={label}>
        ชื่อเอกสาร ({LANG_TAB[lang]})
        <input
          value={d.title?.[lang] ?? ''}
          maxLength={160}
          lang={lang === 'zh' ? 'zh-Hans' : lang}
          onChange={(e) => setText('title', e.target.value)}
          aria-invalid={(lang === 'th' && !d.title?.th?.trim()) || undefined}
          style={{ ...box, width: '100%' }}
        />
      </label>
      <label style={label}>
        ข้อความเต็ม ({LANG_TAB[lang]}) · แบ่งย่อหน้าด้วยบรรทัดว่าง
        <textarea
          value={d.body?.[lang] ?? ''}
          rows={10}
          maxLength={60_000}
          lang={lang === 'zh' ? 'zh-Hans' : lang}
          onChange={(e) => setText('body', e.target.value)}
          aria-invalid={(lang === 'th' && !d.body?.th?.trim()) || undefined}
          style={area}
        />
      </label>
      <div style={note}>
        ภาษาไทยต้องมีเสมอ · ภาษาที่เว้นว่างจะแสดงภาษาสำรองแทน · เปลี่ยนข้อความแล้วควรเปลี่ยนเวอร์ชันและวันที่มีผลด้วย
      </div>
    </div>
  );
}

function ReceiptEditor({ r, onChange }: { r: ReceiptSetting; onChange: (v: ReceiptSetting) => void }) {
  const set = (patch: Partial<ReceiptSetting>) => onChange({ ...r, ...patch });
  const taxOk = r.issuer_tax_id === '' || /^\d{13}$/.test(r.issuer_tax_id);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h3 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 16 }}>ผู้ออกใบเสร็จ (PDF ในประวัติรอบ)</h3>
      <label style={label}>
        ชื่อผู้ออกใบเสร็จ
        <input value={r.issuer_name} maxLength={200} onChange={(e) => set({ issuer_name: e.target.value })} aria-invalid={!r.issuer_name.trim() || undefined} style={{ ...box, width: '100%' }} />
      </label>
      <label style={label}>
        ที่อยู่ (หลายบรรทัดได้)
        <textarea value={r.issuer_address} rows={3} maxLength={500} onChange={(e) => set({ issuer_address: e.target.value })} style={area} />
      </label>
      <label style={label}>
        เลขประจำตัวผู้เสียภาษี (13 หลัก · เว้นว่าง = ไม่พิมพ์)
        <input
          value={r.issuer_tax_id}
          inputMode="numeric"
          maxLength={13}
          onChange={(e) => set({ issuer_tax_id: e.target.value.replace(/[\s-]/g, '') })}
          aria-invalid={!taxOk || undefined}
          style={{ ...box, width: 200, ...(taxOk ? null : { borderColor: C.danger, borderWidth: 1.5 }) }}
        />
      </label>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14.5 }}>
        <input type="checkbox" checked={r.vat_registered} onChange={(e) => set({ vat_registered: e.target.checked })} style={check} />
        จดทะเบียน VAT (ใบเสร็จแสดง VAT ที่รวมในราคา)
      </label>
      <label style={rowLabel}>
        อัตรา VAT (%)
        <NumField label="อัตรา VAT (%)" value={r.vat_rate_pct} onChange={(n) => set({ vat_rate_pct: n ?? NaN })} style={{ width: 90 }} />
      </label>
      {r.vat_registered && !r.issuer_tax_id ? (
        <div role="alert" style={warn}>
          จดทะเบียน VAT ต้องใส่เลขประจำตัวผู้เสียภาษี
        </div>
      ) : null}
      <label style={label}>
        ข้อความท้ายใบเสร็จ (ถ้ามี)
        <input value={r.footer_note} maxLength={300} onChange={(e) => set({ footer_note: e.target.value })} style={{ ...box, width: '100%' }} />
      </label>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14.5 }}>
        <input type="checkbox" checked={r.placeholder !== false} onChange={(e) => set({ placeholder: e.target.checked })} style={check} />
        ยังเป็นค่าตัวอย่าง (รอฝ่ายการเงินยืนยัน · ใบเสร็จพิมพ์บรรทัดแจ้ง)
      </label>
      <div style={note}>ยังไม่จดทะเบียน VAT = ใบเสร็จระบุว่าไม่ใช่ใบกำกับภาษี · มีผลกับใบเสร็จที่เปิดหลังเผยแพร่ (รวมของรอบเก่า)</div>
    </div>
  );
}
