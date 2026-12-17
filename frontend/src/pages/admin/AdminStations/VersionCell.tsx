import { Link } from 'react-router';
import type { AdminGameConfigListRow, ConfigTarget } from '@bcq/shared';
import { P } from '@/app/paths';
import { C, GAME_TH, NUM, T, W } from '../_shared/ui';
import { Pill, Skeleton } from '../_shared/kit';
import { whenText } from '../AdminStationConfig/format';

export interface VersionCellProps {
  row: AdminGameConfigListRow | undefined;
  loading: boolean;
  title?: string;
}

export function VersionCell({ row, loading, title }: VersionCellProps) {
  if (loading) return <Skeleton width={150} height={46} />;
  if (!row) return <span style={{ color: C.muted }}>–</span>;
  return (
    <div title={title} style={{ display: 'flex', flexDirection: 'column', gap: 2, minHeight: 46 }}>
      <span>{row.fallback_game ? GAME_TH[row.fallback_game] : 'ไม่มี'}</span>
      <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
        <span style={{ fontSize: T.xs, color: C.muted, lineHeight: 1.6, ...NUM }}>ฉบับที่ {row.live_version_no}</span>
        {row.pending ? (
          <Pill
            tone="info"
            title={`ฉบับที่ ${row.pending.version_no} มีผล ${whenText(row.pending.effective_at)}`}
            style={{ height: 22, padding: '0 10px' }}
          >
            มีฉบับรอมีผล
          </Pill>
        ) : null}
      </span>
    </div>
  );
}

export interface StationLinkProps {
  target: ConfigTarget | undefined;
  label: string;
}

export function StationLink({ target, label }: StationLinkProps) {
  if (!target) return <span style={{ fontWeight: W.strong }}>{label}</span>;
  return (
    <Link
      to={P.adminStationConfig(target)}
      aria-label={`ตั้งค่าเกม ${label}`}
      style={{ fontWeight: W.strong, color: C.green, textDecoration: 'underline', whiteSpace: 'nowrap' }}
    >
      {label}
    </Link>
  );
}
