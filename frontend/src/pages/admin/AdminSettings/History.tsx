// Change history of the settings (GET /admin/settings/history): who changed which value, before → after.
import { useState } from 'react';
import { useSettingsHistory } from '@/api/adminFinance';
import { ErrorLine } from '../_shared/AdminShell';
import { C, btnOutline, thaiDate } from '../_shared/ui';
import { bkkDate, bkkTime, fmt } from '../AdminFinance/format';
import { Section, bodyRow, th, theadRow } from './fields';

export const KEY_TH: Record<string, string> = {
  prices: 'ราคาต่อคน',
  languages: 'ภาษา',
  gp_rate: 'มูลค่า GP',
  redeem: 'การแลกส่วนลด',
  gp_sources: 'ที่มาของ GP',
  rank_prizes: 'รางวัลอันดับ',
  atk_table: 'ตาราง ATK',
  difficulty: 'ค่าความยากของมินิเกม',
  admin: 'ค่าหลังบ้าน',
  payment: 'การชำระเงิน',
  group_sizes: 'ขนาดกลุ่ม',
  park_hours: 'เวลาเปิดสวน',
  legal_docs: 'ข้อตกลงและนโยบายความเป็นส่วนตัว',
  receipt: 'ใบเสร็จ (ผู้ออก · VAT)',
};

/** long texts (legal documents) are cut in the history line */
const cut = (t: string) => (t.length > 60 ? `${t.slice(0, 57)}…` : t);

function flat(v: unknown, path = '', out = new Map<string, string>()): Map<string, string> {
  if (v && typeof v === 'object') {
    const entries = Array.isArray(v) ? v.map((x, i) => [String(i + 1), x] as const) : Object.entries(v as Record<string, unknown>);
    for (const [k, x] of entries) flat(x, path ? `${path}.${k}` : k, out);
    if (!entries.length) out.set(path, Array.isArray(v) ? '[]' : '{}');
  } else out.set(path, v === null ? '∞/ไม่มี' : typeof v === 'number' ? fmt(v) : String(v));
  return out;
}

/** "solo_adult 100 → 120 · team 90 → 100" (at most 4 changes, then "+N") */
export function changeText(oldV: unknown, newV: unknown): string {
  const a = flat(oldV);
  const b = flat(newV);
  const keys = [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k));
  const show = (t: string | undefined) => (t === undefined ? '–' : cut(t.replace(/\s+/g, ' ')));
  const parts = keys.slice(0, 4).map((k) => `${k || 'ค่า'} ${show(a.get(k))} → ${show(b.get(k))}`);
  return parts.join(' · ') + (keys.length > 4 ? ` · และอีก ${keys.length - 4} ค่า` : '') || 'ไม่มีความต่าง';
}

export function SettingsHistory() {
  const [page, setPage] = useState(1);
  const q = useSettingsHistory(page);
  const pages = q.data ? Math.max(1, Math.ceil(q.data.total / q.data.per_page)) : 1;
  return (
    <Section title="ประวัติการเปลี่ยนค่า" labelId="set-history">
      {q.isError ? <ErrorLine error={q.error} /> : null}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', minWidth: 760, borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr style={theadRow}>
              <th style={th}>เวลา</th>
              <th style={th}>หมวด</th>
              <th style={th}>เปลี่ยน</th>
              <th style={th}>ผู้แก้</th>
            </tr>
          </thead>
          <tbody>
            {(q.data?.rows ?? []).map((r) => (
              <tr key={r.id} style={bodyRow}>
                <td style={{ padding: '9px 6px', whiteSpace: 'nowrap' }}>
                  {thaiDate(bkkDate(r.updated_at))} {bkkTime(r.updated_at)}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>{KEY_TH[r.key] ?? r.key}</td>
                <td style={{ color: C.label, wordBreak: 'break-word' }}>{changeText(r.old_value, r.new_value)}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{r.updated_by ?? '–'}</td>
              </tr>
            ))}
            {q.data && q.data.rows.length === 0 ? (
              <tr>
                <td colSpan={4} style={{ padding: '12px 6px', color: C.muted }}>
                  ยังไม่มีการเปลี่ยนค่า
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {pages > 1 ? (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'flex-end', marginTop: 10, fontSize: 14 }}>
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} style={{ ...btnOutline, height: 36 }}>
            ‹ ก่อนหน้า
          </button>
          <span>
            หน้า {page}/{pages}
          </span>
          <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} style={{ ...btnOutline, height: 36 }}>
            ถัดไป ›
          </button>
        </div>
      ) : null}
    </Section>
  );
}
