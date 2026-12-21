import type { AdminFeedbackSummary } from '@bcq/shared';
import { C, GAME_TH, NUM, RADIUS, T, W } from '../_shared/ui';
import { DateRangePicker, LoadError, Panel, Skeleton, Stars, type DateRange } from '../_shared/kit';
import { fmt } from '../AdminFinance/format';
import { gamePicture } from './gamePicture';
import StarMark from './StarMark';

export interface SummaryProps {
  data: AdminFeedbackSummary | undefined;
  error: unknown;
  retrying: boolean;
  onRetry: () => void;
  range: DateRange;
  today: string;
  onRange: (range: DateRange) => void;
}

const FAV_ROWS = 3;

export default function Summary({ data, error, retrying, onRetry, range, today, onRange }: SummaryProps) {
  return (
    <Panel label="สรุปความเห็น" style={{ gap: 24 }}>
      <div style={{ display: 'flex' }}>
        <DateRangePicker value={range} onChange={onRange} today={today} seasonStart={data?.season_start} />
      </div>
      {error && !data ? (
        <LoadError error={error} onRetry={onRetry} retrying={retrying} />
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '32px 56px' }}>
          <Average data={data} />
          <Histogram data={data} />
          <Favourites data={data} />
        </div>
      )}
    </Panel>
  );
}

interface PartProps {
  data: AdminFeedbackSummary | undefined;
}

function Average({ data }: PartProps) {
  return (
    <div style={{ flex: 'none', minWidth: 212, maxWidth: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, height: 75 }}>
        {data ? (
          <>
            <span style={{ ...NUM, fontSize: T.hero, fontWeight: W.black, color: C.ink, lineHeight: 1.25 }}>
              {data.avg_stars == null ? '–' : data.avg_stars.toFixed(1)}
            </span>
            <span style={{ fontSize: T.lg, color: C.ink, lineHeight: 1.6 }}>จาก 5</span>
          </>
        ) : (
          <Skeleton width={150} height={48} style={{ alignSelf: 'center' }} />
        )}
      </div>
      <div style={{ height: 32 }}>
        {data ? <Stars value={data.avg_stars ?? 0} size={26} /> : <Skeleton width={138} height={24} />}
      </div>
      <div style={{ ...NUM, marginTop: 8, minHeight: 26, lineHeight: 1.6 }}>
        {data ? `${fmt(data.reviews)} ความเห็น จาก ${fmt(data.finished_runs)} คนที่เล่นจบ` : <Skeleton width={200} />}
      </div>
    </div>
  );
}

function Histogram({ data }: PartProps) {
  return (
    <ul style={{ flex: '2 1 320px', minWidth: 0, margin: 0, padding: 0, listStyle: 'none' }}>
      {[5, 4, 3, 2, 1].map((k) => {
        const n = data?.stars[k - 1] ?? 0;
        return (
          <li key={k} style={{ display: 'flex', alignItems: 'center', gap: 12, height: 28 }}>
            <span style={{ ...NUM, width: 12, textAlign: 'right' }}>{k}</span>
            <span style={{ display: 'flex', color: C.green }}>
              <StarMark label="ดาว" />
            </span>
            <span
              aria-hidden="true"
              style={{ flex: 1, height: 10, borderRadius: RADIUS.pill, background: C.line, overflow: 'hidden' }}
            >
              <span
                style={{
                  display: 'block',
                  width: `${data?.reviews ? (n / data.reviews) * 100 : 0}%`,
                  height: 10,
                  borderRadius: RADIUS.pill,
                  background: C.green,
                }}
              />
            </span>
            <span style={{ ...NUM, minWidth: 56, textAlign: 'right', whiteSpace: 'nowrap' }}>
              {data ? `${fmt(n)} คน` : ''}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Favourites({ data }: PartProps) {
  return (
    <div style={{ flex: '1 1 260px', minWidth: 0 }}>
      <h2 style={{ margin: '0 0 4px', fontSize: T.md, fontWeight: W.strong, color: C.ink, lineHeight: 1.6 }}>
        เกมที่ชอบมากที่สุด
      </h2>
      <div style={{ minHeight: FAV_ROWS * 48 }}>
        {data ? (
          data.fav.length ? (
            data.fav.map((f) => (
              <div key={f.station_id} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 48 }}>
                <img
                  src={gamePicture(f.game)}
                  alt=""
                  width={44}
                  height={44}
                  style={{ flex: 'none', objectFit: 'contain' }}
                />
                <span style={{ flex: 1, minWidth: 0, color: C.ink, lineHeight: 1.6 }}>{GAME_TH[f.game]}</span>
                <span style={{ ...NUM, whiteSpace: 'nowrap' }}>{fmt(f.n)} คน</span>
              </div>
            ))
          ) : (
            <div style={{ color: C.muted, lineHeight: 1.6 }}>ยังไม่มีคนเลือกเกมที่ชอบ</div>
          )
        ) : (
          Array.from({ length: FAV_ROWS }, (_, i) => (
            <div key={i} style={{ height: 48, display: 'flex', alignItems: 'center' }}>
              <Skeleton height={24} />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
