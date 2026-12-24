import type { ReactNode } from 'react';
import type { AdminStatsStation } from '@bcq/shared';
import { TableWrap, Th, tdStyle } from '../_shared/kit';
import { C, GAME_TH, NUM, RADIUS, T, W } from '../_shared/ui';
import { fmt } from '../AdminFinance/format';

const LOW_STEP = 5;
const MIN_FIGURE = 44;
const DIGIT = 10;
const UNIT = 28;

interface FigureProps {
  alert: boolean;
  children: ReactNode;
}

function Figure({ alert, children }: FigureProps) {
  if (!alert) return <>{children}</>;
  return (
    <span style={{ position: 'relative', fontWeight: W.strong, color: C.offFg }}>
      {children}
      <span className="sr-only"> ควรไปดู</span>
    </span>
  );
}

interface StationTableProps {
  stations: AdminStatsStation[];
  days: string;
}

export default function StationTable({ stations, days }: StationTableProps) {
  const most = Math.max(1, ...stations.map((s) => s.players));
  const figureWidth = Math.max(MIN_FIGURE, fmt(most).length * DIGIT + UNIT);
  const number = { ...tdStyle('right'), ...NUM, whiteSpace: 'nowrap' } as const;
  return (
    <TableWrap label="แต่ละสถานี" minWidth={680} maxHeight="none">
      <thead>
        <tr>
          <Th style={{ width: '26%' }}>สถานี</Th>
          <Th style={{ width: '28%' }}>ผู้เล่น ({days})</Th>
          <Th align="right" style={{ width: '14%' }}>
            อยู่ตอนนี้
          </Th>
          <Th align="right" style={{ width: '16%' }}>
            ขั้นเฉลี่ย (เต็ม 10)
          </Th>
          <Th align="right" style={{ width: '16%' }}>
            ใช้เกมสำรอง
          </Th>
        </tr>
      </thead>
      <tbody>
        {stations.map((s) => (
          <tr key={s.id}>
            <th scope="row" style={{ ...tdStyle(), fontWeight: W.regular }}>
              <div style={{ fontWeight: W.strong, color: C.ink }}>
                {s.id} {s.name}
              </div>
              <div style={{ fontSize: T.sm, color: C.muted }}>{GAME_TH[s.game]}</div>
            </th>
            <td style={tdStyle()}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span style={{ ...NUM, flex: 'none', minWidth: figureWidth, fontWeight: W.strong, color: C.ink }}>
                  {fmt(s.players)} คน
                </span>
                <span
                  aria-hidden="true"
                  style={{ flex: 1, height: 8, borderRadius: RADIUS.pill, background: C.line, overflow: 'hidden' }}
                >
                  <span
                    style={{
                      display: 'block',
                      width: `${(s.players / most) * 100}%`,
                      height: '100%',
                      borderRadius: RADIUS.pill,
                      background: C.green,
                    }}
                  />
                </span>
              </div>
            </td>
            <td style={number}>
              <Figure alert={s.busy}>{fmt(s.now)} คน</Figure>
            </td>
            <td style={number}>
              <Figure alert={s.avg_step !== null && s.avg_step < LOW_STEP}>
                {s.avg_step === null ? '–' : s.avg_step.toFixed(1)}
              </Figure>
            </td>
            <td style={number}>
              <Figure alert={s.camera}>{s.fallback_pct}%</Figure>
            </td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}
