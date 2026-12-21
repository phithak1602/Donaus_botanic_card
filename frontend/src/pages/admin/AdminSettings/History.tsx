// Change history of the settings (GET /admin/settings/history): who changed which value, before → after.
import { useState } from 'react';
import { useSettingsHistory } from '@/api/adminFinance';
import { C, NUM, T, thaiDate } from '../_shared/ui';
import { Button, Card, EmptyState, LoadError, SkeletonRows, TableWrap, Th, tdStyle } from '../_shared/kit';
import { bkkDate, bkkTime, fmt } from '../AdminFinance/format';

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
  receipt: 'ใบเสร็จ (ผู้ออก VAT)',
};

/** long texts (legal documents) are cut in the history line */
const cut = (t: string) => (t.length > 60 ? `${t.slice(0, 57)}…` : t);

function flat(v: unknown, path = '', out = new Map<string, string>()): Map<string, string> {
  if (v && typeof v === 'object') {
    const entries = Array.isArray(v)
      ? v.map((x, i) => [String(i + 1), x] as const)
      : Object.entries(v as Record<string, unknown>);
    for (const [k, x] of entries) flat(x, path ? `${path}.${k}` : k, out);
    if (!entries.length) out.set(path, Array.isArray(v) ? '[]' : '{}');
  } else out.set(path, v === null ? '∞/ไม่มี' : typeof v === 'number' ? fmt(v) : String(v));
  return out;
}

/** "solo_adult 100 → 120, team 90 → 100" (at most 4 changes, then "+N") */
export function changeText(oldV: unknown, newV: unknown): string {
  const a = flat(oldV);
  const b = flat(newV);
  const keys = [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k));
  const show = (t: string | undefined) => (t === undefined ? '–' : cut(t.replace(/\s+/g, ' ')));
  const parts = keys.slice(0, 4).map((k) => `${k || 'ค่า'} ${show(a.get(k))} → ${show(b.get(k))}`);
  return parts.join(', ') + (keys.length > 4 ? ` และอีก ${keys.length - 4} ค่า` : '') || 'ไม่มีความต่าง';
}

export function SettingsHistory() {
  const [page, setPage] = useState(1);
  const q = useSettingsHistory(page);
  const pages = q.data ? Math.max(1, Math.ceil(q.data.total / q.data.per_page)) : 1;
  return (
    <Card title="ประวัติการเปลี่ยนค่า">
      {q.isError ? (
        <LoadError error={q.error} onRetry={() => void q.refetch()} retrying={q.isFetching} />
      ) : !q.data ? (
        <SkeletonRows rows={6} />
      ) : q.data.rows.length === 0 ? (
        <EmptyState title="ยังไม่มีการเปลี่ยนค่า" hint="แก้ค่าในหน้านี้แล้วกดเผยแพร่ ประวัติการเปลี่ยนจะขึ้นที่นี่" />
      ) : (
        <TableWrap label="ประวัติการเปลี่ยนค่า" minWidth={760}>
          <thead>
            <tr>
              <Th>เวลา</Th>
              <Th>หมวด</Th>
              <Th>เปลี่ยน</Th>
              <Th>ผู้แก้</Th>
            </tr>
          </thead>
          <tbody>
            {q.data.rows.map((r) => (
              <tr key={r.id}>
                <td style={{ ...tdStyle(), whiteSpace: 'nowrap' }}>
                  {thaiDate(bkkDate(r.updated_at))} {bkkTime(r.updated_at)}
                </td>
                <td style={{ ...tdStyle(), whiteSpace: 'nowrap' }}>{KEY_TH[r.key] ?? r.key}</td>
                <td style={{ ...tdStyle(), color: C.label, wordBreak: 'break-word' }}>
                  {changeText(r.old_value, r.new_value)}
                </td>
                <td style={{ ...tdStyle(), whiteSpace: 'nowrap' }}>{r.updated_by ?? '–'}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
      {pages > 1 ? (
        <div
          style={{
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            justifyContent: 'flex-end',
            fontSize: T.sm,
            lineHeight: 1.6,
          }}
        >
          <Button size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            ‹ ก่อนหน้า
          </Button>
          <span style={{ ...NUM, minWidth: 72, textAlign: 'center' }}>
            หน้า {page}/{pages}
          </span>
          <Button size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            ถัดไป ›
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
