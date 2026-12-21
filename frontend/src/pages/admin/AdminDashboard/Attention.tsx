import type { AdminDashboard } from '@bcq/shared';
import { ArrowButton, EmptyState, SkeletonRows } from '../_shared/kit';
import { C, T, W } from '../_shared/ui';
import { mattersOf } from './matters';

interface AttentionProps {
  dash?: AdminDashboard;
}

export default function Attention({ dash }: AttentionProps) {
  if (!dash) return <SkeletonRows rows={3} height={56} />;
  const matters = mattersOf(dash);
  if (!matters.length)
    return (
      <EmptyState title="ตอนนี้ไม่มีเรื่องที่ต้องดูแล" hint="ไม่มีสถานีคนแน่น กล้องปกติ และไม่มีคะแนนหรือชื่อที่รอตรวจ ถ้ามีเรื่องใหม่จะขึ้นที่นี่เอง" />
    );
  return (
    <ul style={{ listStyle: 'none', margin: '-16px 0 0', padding: 0 }}>
      {matters.map((m, i) => (
        <li
          key={m.key}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '12px 24px',
            padding: '16px 0',
            borderTop: i ? `1px solid ${C.rowLine}` : undefined,
            lineHeight: 1.6,
          }}
        >
          <div style={{ flex: '1 1 220px', minWidth: 0 }}>
            <div style={{ fontSize: T.tab, fontWeight: W.strong, color: C.ink }}>{m.title}</div>
            <div style={{ fontSize: T.md, color: C.label }}>{m.sub}</div>
          </div>
          <span data-tour={i ? undefined : 'attention'} style={{ display: 'inline-flex' }}>
            <ArrowButton to={m.to}>
              {m.action}
              <span className="sr-only"> {m.title}</span>
            </ArrowButton>
          </span>
        </li>
      ))}
    </ul>
  );
}
