-- 004 · settings for the player's own area (Profile / RunHistory / Settings / Legal)
--   legal_docs : full text of the terms and the privacy notice (Legal page, "อ่านฉบับเต็ม"), 3 languages,
--                with version + effective date. PLACEHOLDER texts: the owner replaces them with the legal team's
--                wording (docs/11 C9) — set "placeholder": false then.
--   receipt    : issuer shown on the receipt PDF (GET /me/runs/:id/receipt.pdf) and how VAT is printed.
--                PLACEHOLDER issuer details: finance still has to confirm the receiving account / tax invoice
--                rules (docs/11 C2). Until then the PDF says it is not a tax invoice and prints a notice line.
-- Data only (no structure change); INSERT IGNORE keeps values staff already edited.
-- Works on MariaDB 10.4+ and MySQL 8.0.16+.

INSERT IGNORE INTO settings (setting_key, setting_value, note) VALUES
('legal_docs', '{
  "terms": {
    "version": "0.0-placeholder",
    "effective_date": "2026-12-01",
    "placeholder": true,
    "title": { "th": "ข้อตกลงการใช้งาน", "en": "Terms of use", "zh": "使用条款" },
    "body": {
      "th": "[ข้อความตัวอย่าง] รอข้อความจากฝ่ายกฎหมาย",
      "en": "[Placeholder] Waiting for the text from the legal team",
      "zh": "[占位文本] 等待法务部门提供文本"
    }
  },
  "privacy": {
    "version": "0.0-placeholder",
    "effective_date": "2026-12-01",
    "placeholder": true,
    "title": { "th": "นโยบายความเป็นส่วนตัว (PDPA)", "en": "Privacy notice (PDPA)", "zh": "隐私声明（PDPA）" },
    "body": {
      "th": "[ข้อความตัวอย่าง] รอข้อความจากฝ่ายกฎหมาย",
      "en": "[Placeholder] Waiting for the text from the legal team",
      "zh": "[占位文本] 等待法务部门提供文本"
    }
  }
}', 'ข้อตกลง/นโยบายความเป็นส่วนตัว ฉบับเต็ม 3 ภาษา (ข้อความตัวอย่าง รอฝ่ายกฎหมาย)'),
('receipt', '{
  "issuer_name": "องค์การสวนพฤกษศาสตร์",
  "issuer_address": "",
  "issuer_tax_id": "",
  "vat_registered": false,
  "vat_rate_pct": 7,
  "footer_note": "",
  "placeholder": true
}', 'ผู้ออกใบเสร็จและการแสดง VAT บนใบเสร็จ PDF (รอฝ่ายการเงินยืนยัน)');

INSERT IGNORE INTO schema_version (version) VALUES ('1.0.3');
