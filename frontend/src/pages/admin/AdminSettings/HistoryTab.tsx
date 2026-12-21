import type { CSSProperties } from 'react';
import type { AdminSettingsHistoryRow } from '@bcq/shared';
import { useSettingsHistory } from '@/api/adminFinance';
import { useSessionExpired } from '../_shared/AdminShell';
import { C, NUM } from '../_shared/ui';
import { EmptyState, LoadError, Pager, SkeletonRows, TableWrap, Th, cellKey, tdStyle } from '../_shared/kit';
import { bkkDateTime } from '../AdminFinance/format';
import { describeChange, topicOf } from './changes';

const SHOWN = 6;

export interface HistoryTabProps {
  page: number;
  onPage: (page: number) => void;
}

export default function HistoryTab({ page, onPage }: HistoryTabProps) {
  const q = useSettingsHistory(page);
  useSessionExpired(q.error);
  if (q.isError) return <LoadError error={q.error} onRetry={() => void q.refetch()} retrying={q.isFetching} />;
  if (!q.data) return <SkeletonRows rows={8} height={32} label="กำลังโหลดประวัติการแก้" />;
  const { rows, total, per_page } = q.data;
  if (total === 0)
    return (
      <div style={{ padding: '16px 0' }}>
        <EmptyState title="ยังไม่มีการแก้ค่า" hint="เมื่อกดเผยแพร่ จะเห็นที่นี่ว่าใครแก้อะไร เมื่อไร จากค่าเดิมเป็นค่าใหม่" />
      </div>
    );
  return (
    <>
      <TableWrap label="ประวัติการแก้" minWidth={860} maxHeight="none">
        <thead>
          <tr>
            <Th>เรื่อง</Th>
            <Th>แก้อะไร</Th>
            <Th>ค่าเดิม</Th>
            <Th>ค่าใหม่</Th>
            <Th>ใครแก้</Th>
            <Th align="right">เมื่อไร</Th>
          </tr>
        </thead>
        {rows.map((r, i) => (
          <Entry key={r.id} row={r} last={i === rows.length - 1} />
        ))}
      </TableWrap>
      <Pager page={page} pages={Math.ceil(total / per_page)} onPage={onPage} total={total} perPage={per_page} />
    </>
  );
}

interface EntryProps {
  row: AdminSettingsHistoryRow;
  last: boolean;
}

const top: CSSProperties = { ...tdStyle(), verticalAlign: 'top' };

function Entry({ row, last }: EntryProps) {
  const changes = describeChange(row.key, row.old_value, row.new_value);
  const more = changes.length - SHOWN;
  const lines = changes.slice(0, SHOWN);
  const height = lines.length + (more > 0 ? 1 : 0);
  const open: CSSProperties = { borderBottom: 0, paddingBottom: 0 };
  const whole: CSSProperties = last ? { ...top, borderBottom: 0 } : top;
  const line = (k: number): CSSProperties => ({
    ...top,
    overflowWrap: 'anywhere',
    ...(k < height - 1 ? open : null),
  });
  return (
    <tbody>
      {lines.map((c, k) => (
        <tr key={c.what}>
          {k === 0 ? (
            <td rowSpan={height} style={{ ...cellKey(), ...whole, color: C.ink }}>
              {topicOf(row.key)}
            </td>
          ) : null}
          <td style={{ ...line(k), paddingLeft: 12 }}>{c.what}</td>
          <td style={line(k)}>{c.before}</td>
          <td style={{ ...line(k), color: C.ink, paddingRight: 12 }}>{c.after}</td>
          {k === 0 ? (
            <>
              <td rowSpan={height} style={whole}>
                {row.updated_by ?? 'ไม่ทราบชื่อ'}
              </td>
              <td rowSpan={height} style={{ ...whole, ...NUM, textAlign: 'right', whiteSpace: 'nowrap' }}>
                {bkkDateTime(row.updated_at)} น.
              </td>
            </>
          ) : null}
        </tr>
      ))}
      {more > 0 ? (
        <tr>
          <td colSpan={3} style={{ ...line(height), color: C.muted }}>
            และอีก {more} ค่า
          </td>
        </tr>
      ) : null}
    </tbody>
  );
}
