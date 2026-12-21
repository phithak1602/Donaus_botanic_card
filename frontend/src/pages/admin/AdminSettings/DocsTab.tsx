import type { Lang, LegalDocId, LegalDocSetting, LegalDocsSetting, ReceiptSetting } from '@bcq/shared';
import Choice from '../_shared/Choice';
import { Segmented } from '../_shared/kit';
import { DOC_TH, LANG_TH, NOT_IN_USE, isUnnamedVersion } from './changes';
import DayField from '../_shared/DayField';
import { Grid, Group, Labelled, NumberField, TextField, Tick } from './fields';

export interface DocPlace {
  doc: LegalDocId;
  lang: Lang;
}

export interface DocsTabProps {
  legal: LegalDocsSetting | undefined;
  saved: LegalDocsSetting | undefined;
  receipt: ReceiptSetting | undefined;
  place: DocPlace;
  onPlace: (place: DocPlace) => void;
  onLegal: (value: LegalDocsSetting) => void;
  onReceipt: (value: ReceiptSetting) => void;
}

export default function DocsTab({ legal, saved, receipt, place, onPlace, onLegal, onReceipt }: DocsTabProps) {
  return (
    <>
      {legal ? (
        <Documents
          legal={legal}
          savedVersion={saved?.[place.doc].version ?? ''}
          published={saved?.[place.doc].placeholder === false}
          place={place}
          onPlace={onPlace}
          onChange={onLegal}
        />
      ) : null}
      {receipt ? <Receipt value={receipt} first={!legal} onChange={onReceipt} /> : null}
    </>
  );
}

interface DocumentsProps {
  legal: LegalDocsSetting;
  savedVersion: string;
  published: boolean;
  place: DocPlace;
  onPlace: (place: DocPlace) => void;
  onChange: (value: LegalDocsSetting) => void;
}

function Documents({ legal, savedVersion, published, place, onPlace, onChange }: DocumentsProps) {
  const { doc, lang } = place;
  const d = legal[doc];
  const set = (patch: Partial<LegalDocSetting>) => onChange({ ...legal, [doc]: { ...d, ...patch } });
  const setText = (field: 'title' | 'body', text: string) => {
    const next = { ...d[field], [lang]: text };
    if (text === '' && lang !== 'th') delete next[lang];
    set({ [field]: next });
  };
  const page = lang === 'zh' ? 'zh-Hans' : lang;
  return (
    <Group
      first
      title={
        <>
          ข้อตกลงและ
          <br />
          ความเป็นส่วนตัว
        </>
      }
      note={published ? 'ใช้จริงแล้ว ผู้เล่นอ่านข้อความนี้ในเกม' : 'ตอนนี้ยังเป็นข้อความตัวอย่าง รอฝ่ายกฎหมาย'}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ marginBottom: 12 }}>
          <Segmented<LegalDocId>
            label="เอกสาร"
            value={doc}
            options={(Object.keys(DOC_TH) as LegalDocId[]).map((value) => ({ value, label: DOC_TH[value] }))}
            onChange={(next) => onPlace({ ...place, doc: next })}
          />
        </div>
        <Grid columns={3}>
          <Labelled label="ภาษาที่แก้">
            <Choice<Lang>
              label="ภาษาที่แก้"
              value={lang}
              options={(Object.keys(LANG_TH) as Lang[]).map((value) => ({ value, label: LANG_TH[value] }))}
              onChange={(next) => onPlace({ ...place, lang: next })}
            />
          </Labelled>
          <TextField
            id={`${doc}.version`}
            label="เวอร์ชัน"
            value={isUnnamedVersion(d.version) ? '' : d.version}
            hint={NOT_IN_USE}
            maxLength={40}
            onChange={(version) => set({ version: version || (isUnnamedVersion(savedVersion) ? savedVersion : '') })}
          />
          <div style={{ minWidth: 0, paddingBottom: 23 }}>
            <DayField label="มีผลตั้งแต่" value={d.effective_date} onChange={(effective_date) => set({ effective_date })} />
          </div>
        </Grid>
        <TextField
          id={`${doc}.title.${lang}`}
          label="ชื่อเอกสาร"
          value={d.title[lang] ?? ''}
          lang={page}
          maxLength={160}
          onChange={(text) => setText('title', text)}
        />
        <TextField
          id={`${doc}.body.${lang}`}
          label="ข้อความเต็ม"
          value={d.body[lang] ?? ''}
          lang={page}
          rows={6}
          maxLength={60_000}
          onChange={(text) => setText('body', text)}
        />
        <Tick checked={d.placeholder === false} onChange={(on) => set({ placeholder: !on })}>
          ใช้เอกสารนี้จริง ฝ่ายกฎหมายตรวจแล้ว
        </Tick>
      </div>
    </Group>
  );
}

interface ReceiptProps {
  value: ReceiptSetting;
  first: boolean;
  onChange: (value: ReceiptSetting) => void;
}

function Receipt({ value, first, onChange }: ReceiptProps) {
  const set = (patch: Partial<ReceiptSetting>) => onChange({ ...value, ...patch });
  return (
    <Group first={first} title="ใบเสร็จ" note="ข้อมูลที่พิมพ์ในใบเสร็จ PDF">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <TextField
          id="receipt.issuer_name"
          label="ชื่อผู้ออกใบเสร็จ"
          value={value.issuer_name}
          maxLength={200}
          onChange={(issuer_name) => set({ issuer_name })}
        />
        <TextField
          id="receipt.issuer_address"
          label="ที่อยู่"
          value={value.issuer_address}
          rows={2}
          maxLength={500}
          onChange={(issuer_address) => set({ issuer_address })}
        />
        <Grid columns={2} narrowest={200}>
          <TextField
            id="receipt.issuer_tax_id"
            label="เลขประจำตัวผู้เสียภาษี 13 หลัก"
            value={value.issuer_tax_id}
            maxLength={17}
            numeric
            onChange={(typed) => set({ issuer_tax_id: typed.replace(/\D/g, '').slice(0, 13) })}
          />
          <NumberField
            id="receipt.vat_rate_pct"
            label="อัตรา VAT"
            unit="%"
            value={value.vat_rate_pct}
            onChange={(vat_rate_pct) => set({ vat_rate_pct })}
          />
        </Grid>
        <div style={{ marginBottom: 12 }}>
          <Tick checked={value.vat_registered} onChange={(vat_registered) => set({ vat_registered })}>
            จดทะเบียน VAT
          </Tick>
        </div>
        <TextField
          id="receipt.footer_note"
          label="ข้อความท้ายใบเสร็จ (ถ้ามี)"
          value={value.footer_note}
          maxLength={300}
          onChange={(footer_note) => set({ footer_note })}
        />
        <Tick checked={value.placeholder === false} onChange={(on) => set({ placeholder: !on })}>
          ฝ่ายการเงินยืนยันข้อมูลใบเสร็จแล้ว
        </Tick>
      </div>
    </Group>
  );
}
