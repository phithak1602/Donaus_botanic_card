import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { AdminRankingRow, Mode } from '@bcq/shared';
import { useAdminRanking } from '@/api/adminStats';
import { ApiError } from '@/api/client';
import { useSessionExpired } from '../_shared/AdminShell';
import Choice from '../_shared/Choice';
import {
  EmptyState,
  LoadError,
  Pager,
  Pill,
  Segmented,
  SkeletonRows,
  TableWrap,
  Th,
  cellKey,
  tdStyle,
  useShellHead,
} from '../_shared/kit';
import { C, MODE_TH, NUM, T, W, thaiDate } from '../_shared/ui';
import { fmt } from '../AdminFinance/format';

const MODE_OPTIONS = (Object.keys(MODE_TH) as Mode[]).map((value) => ({ value, label: MODE_TH[value] }));
const EVERY = { value: 'all', label: 'ทุกฤดูกาล' };

export default function Ranking() {
  const [params, setParams] = useSearchParams();
  const mode = MODE_OPTIONS.find((m) => m.value === params.get('mode'))?.value ?? 'medium';
  const season = /^(all|[1-9]\d{0,8})$/.exec(params.get('season') ?? '')?.[0] ?? '';
  const page = Math.min(10_000, Math.max(1, Math.floor(Number(params.get('page'))) || 1));
  const list = useAdminRanking({ mode, season, page });
  useSessionExpired(list.error);
  const d = list.data;
  useShellHead({ updatedAt: d ? Date.parse(d.generated_at) : undefined });

  const go = (change: Record<string, string>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('page');
        for (const [key, value] of Object.entries(change)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  const toPage = (n: number) => go({ page: n > 1 ? String(n) : '' });

  const pages = d ? Math.max(1, Math.ceil(d.total / d.per_page)) : 1;
  const tooFar = d !== undefined && !list.isPlaceholderData && page > pages;
  const seasonGone = Boolean(season) && list.error instanceof ApiError && list.error.status === 404;
  useEffect(() => {
    if (seasonGone) go({ season: '' });
    else if (tooFar) toPage(pages);
  });

  const seasons = d ? [...d.seasons.map((s) => ({ value: String(s.id), label: s.name_th })), EVERY] : [];
  const chosen = season || (d ? String(d.season ?? 'all') : '');

  return (
    <>
      <div data-tour="rank-filter" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <Segmented label="ระดับ" value={mode} options={MODE_OPTIONS} onChange={(value) => go({ mode: value })} />
        <Choice
          label="ฤดูกาล"
          value={chosen}
          options={seasons}
          disabled={!d}
          onChange={(value) => go({ season: value })}
          style={{ width: 240, maxWidth: '100%' }}
        />
      </div>
      {list.isError && !seasonGone ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} retrying={list.isFetching} />
      ) : null}
      {d ? (
        <div
          aria-busy={list.isPlaceholderData || undefined}
          style={{ opacity: list.isPlaceholderData ? 0.5 : 1, transition: 'opacity 150ms' }}
        >
          {d.rows.length ? (
            <RankTable rows={d.rows} total={d.stations_total} />
          ) : (
            <EmptyState
              title={`ยังไม่มีคะแนนระดับ${MODE_TH[d.mode]}ในฤดูกาลที่เลือก`}
              hint="ชื่อจะขึ้นที่นี่เมื่อมีผู้เล่นได้คะแนนจากสถานีแรก ลองเลือกระดับหรือฤดูกาลอื่น"
            />
          )}
        </div>
      ) : list.isError && !seasonGone ? null : (
        <SkeletonRows rows={8} height={42} label="กำลังโหลดอันดับคะแนน" />
      )}
      {d?.held ? (
        <div style={{ fontSize: T.sm, lineHeight: 1.6, color: C.muted }}>
          {`อีก ${fmt(d.held)} คนยังไม่ขึ้นอันดับ เพราะคะแนนหรือชื่อรอพนักงานตรวจ `}
          <Link to="/admin/review" style={{ color: C.green, fontWeight: W.strong, whiteSpace: 'nowrap' }}>
            ไปหน้าเรื่องที่ต้องตรวจ
          </Link>
        </div>
      ) : null}
      {d && pages > 1 ? (
        <Pager page={page} pages={pages} onPage={toPage} total={d.total} perPage={d.per_page} unit="คน" />
      ) : null}
    </>
  );
}

function RankTable({ rows, total }: { rows: AdminRankingRow[]; total: number }) {
  const number = { ...tdStyle('right'), ...NUM } as const;
  return (
    <TableWrap label="อันดับคะแนน" minWidth={680} maxHeight="none">
      <thead>
        <tr>
          <Th align="right" style={{ width: 72 }}>
            อันดับ
          </Th>
          <Th>ผู้เล่น</Th>
          <Th align="right">คะแนน</Th>
          <Th align="right">เบอร์โทร</Th>
          <Th align="right">วันที่เล่น</Th>
          <Th align="right">เล่นไปกี่ด่าน</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.user_id}>
            <td style={number}>{fmt(r.rank)}</td>
            <td style={cellKey()}>
              <Link
                to={`/admin/pins?tab=all&q=${encodeURIComponent(r.nickname)}`}
                className="admin-name-link"
                style={{ color: C.ink }}
              >
                {r.nickname}
              </Link>
            </td>
            <td style={{ ...cellKey('right'), ...NUM }}>{fmt(r.score)}</td>
            <td style={{ ...number, whiteSpace: 'nowrap' }}>{r.phone_masked}</td>
            <td style={{ ...number, whiteSpace: 'nowrap' }}>{thaiDate(r.play_date)}</td>
            <td style={tdStyle('right')}>
              <Pill tone={r.completed ? 'ok' : 'neutral'}>
                {r.completed ? `เล่นครบ ${fmt(total)} ด่าน` : `เล่นแล้ว ${fmt(r.stations_played)} จาก ${fmt(total)} ด่าน`}
              </Pill>
            </td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}
