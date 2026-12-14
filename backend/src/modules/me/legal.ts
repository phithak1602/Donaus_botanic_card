// Legal documents (terms / privacy) from settings.legal_docs, 3 languages + version + effective date.
// The shipped value (migration 004) is a placeholder for the legal team's text (docs/11 C9); the same placeholder
// is used here when the key is missing (fresh install from seed.sql only).
import type { Lang, LegalDoc, LegalDocId, LegalDocsSetting, ReceiptSetting, Settings } from '@bcq/shared';

const PLACEHOLDER_BODY = {
  th: '[ข้อความตัวอย่าง] รอข้อความจากฝ่ายกฎหมาย',
  en: '[Placeholder] Waiting for the text from the legal team',
  zh: '[占位文本] 等待法务部门提供文本',
};

export const DEFAULT_LEGAL_DOCS: LegalDocsSetting = {
  terms: {
    version: '0.0-placeholder',
    effective_date: '2026-12-01',
    placeholder: true,
    title: { th: 'ข้อตกลงการใช้งาน', en: 'Terms of use', zh: '使用条款' },
    body: PLACEHOLDER_BODY,
  },
  privacy: {
    version: '0.0-placeholder',
    effective_date: '2026-12-01',
    placeholder: true,
    title: { th: 'นโยบายความเป็นส่วนตัว (PDPA)', en: 'Privacy notice (PDPA)', zh: '隐私声明（PDPA）' },
    body: PLACEHOLDER_BODY,
  },
};

export const DEFAULT_RECEIPT: ReceiptSetting = {
  issuer_name: 'องค์การสวนพฤกษศาสตร์',
  issuer_address: '',
  issuer_tax_id: '',
  vat_registered: false,
  vat_rate_pct: 7,
  footer_note: '',
  placeholder: true,
};

const extra = (s: Settings) => s as unknown as Record<string, unknown>;

export function receiptSetting(s: Settings): ReceiptSetting {
  const r = extra(s).receipt as Partial<ReceiptSetting> | undefined;
  return { ...DEFAULT_RECEIPT, ...(r && typeof r === 'object' ? r : {}) };
}

/** The document in `lang`, else the settings' fallback language, else Thai, else any language that has text. */
export function legalDoc(s: Settings, doc: LegalDocId, lang: Lang): LegalDoc {
  const all = extra(s).legal_docs as Partial<LegalDocsSetting> | undefined;
  const d = all?.[doc] ?? DEFAULT_LEGAL_DOCS[doc];
  const order: Lang[] = [lang, s.languages?.fallback ?? 'th', 'th', 'en', 'zh'];
  const use = order.find((l) => d.body?.[l]) ?? lang;
  return {
    doc,
    lang: use,
    version: String(d.version ?? ''),
    effective_date: String(d.effective_date ?? ''),
    title: d.title?.[use] ?? d.title?.th ?? '',
    body: d.body?.[use] ?? '',
    placeholder: d.placeholder === true,
  };
}
