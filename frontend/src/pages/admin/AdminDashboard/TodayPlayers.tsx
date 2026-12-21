import { Link } from 'react-router';
import type { AdminTodayStatus } from '@bcq/shared';
import { useTodayPlayers } from '@/api/adminFinance';
import { ErrorLine, useSessionExpired } from '../_shared/AdminShell';
import {
  Button,
  EmptyState,
  LoadError,
  Pill,
  SkeletonRows,
  TableWrap,
  Th,
  cellKey,
  tdStyle,
  type PillTone,
} from '../_shared/kit';
import { C, NUM, T, W } from '../_shared/ui';
import { bkkTime, fmt } from '../AdminFinance/format';
import './dashboard.css';

const OUTCOME: Record<AdminTodayStatus, [string, PillTone]> = {
  completed: ['ครบแล้ว', 'ok'],
  playing: ['กำลังเล่น', 'info'],
  stopped: ['เลิกก่อนครบ', 'neutral'],
};
const STATIONS = 10;

export default function TodayPlayers() {
  const list = useTodayPlayers();
  useSessionExpired(list.error);
  const rows = list.data?.pages.flatMap((p) => p.rows) ?? [];
  if (list.isError && !rows.length)
    return <LoadError error={list.error} onRetry={() => void list.refetch()} retrying={list.isFetching} />;
  if (list.isPending) return <SkeletonRows rows={8} height={42} />;
  if (!rows.length) return <EmptyState title="ยังไม่มีผู้เล่นวันนี้" hint="รายชื่อจะขึ้นที่นี่เมื่อมีผู้เริ่มเล่นรอบแรกของวัน" />;
  const number = { ...tdStyle('right'), ...NUM } as const;
  return (
    <>
      <TableWrap label="ผู้เล่นวันนี้" minWidth={600} maxHeight="none">
        <thead>
          <tr>
            <Th style={{ width: '30%' }}>ผู้เล่น</Th>
            <Th style={{ width: '20%' }}>เริ่มเล่น</Th>
            <Th align="right" style={{ width: '14%' }}>
              สถานี
            </Th>
            <Th align="right" style={{ width: '16%' }}>
              คะแนน
            </Th>
            <Th align="right" style={{ width: '20%' }}>
              สถานะ
            </Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const [label, tone] = OUTCOME[r.status];
            return (
              <tr key={r.run_id}>
                <td style={cellKey()}>
                  <Link
                    to={`/admin/pins?tab=all&q=${encodeURIComponent(r.nickname)}`}
                    className="dash-player"
                    style={{ color: C.ink }}
                  >
                    {r.nickname}
                  </Link>
                  {r.group_name ? (
                    <div style={{ fontSize: T.sm, fontWeight: W.regular, color: C.muted }}>{r.group_name}</div>
                  ) : null}
                </td>
                <td style={{ ...tdStyle(), ...NUM, whiteSpace: 'nowrap' }}>{bkkTime(r.started_at)} น.</td>
                <td style={number}>{`${r.stations}/${STATIONS}`}</td>
                <td style={number}>{fmt(r.score)}</td>
                <td style={tdStyle('right')}>
                  <Pill tone={tone}>{label}</Pill>
                </td>
              </tr>
            );
          })}
        </tbody>
      </TableWrap>
      {list.isError ? <ErrorLine error={list.error} /> : null}
      {list.hasNextPage ? (
        <Button
          busy={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
          style={{ alignSelf: 'center', minWidth: 160 }}
        >
          แสดงเพิ่ม
        </Button>
      ) : null}
    </>
  );
}
