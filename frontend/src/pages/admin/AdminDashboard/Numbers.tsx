import type { AdminDashboard } from '@bcq/shared';
import { NumberStrip } from '../_shared/kit';
import { Icon } from '../_shared/icons';
import { C } from '../_shared/ui';
import { fmt, money } from '../AdminFinance/format';

interface NumbersProps {
  dash?: AdminDashboard;
}

export default function Numbers({ dash }: NumbersProps) {
  const t = dash?.today;
  const players = t?.players ?? 0;
  const done = t?.completed ?? 0;
  return (
    <NumberStrip
      label="ผู้เล่นวันนี้"
      value={fmt(players)}
      unit="คน"
      loading={!dash}
      items={[
        { label: 'กำลังเล่นอยู่', value: `${fmt(t?.playing ?? 0)} คน`, sub: `จาก ${fmt(players)} คน` },
        {
          label: 'เล่นครบ 10 สถานี',
          value: `${fmt(done)} คน`,
          sub: players ? `${Math.round((done / players) * 100)}% ของผู้เล่น` : 'ยังไม่มีผู้เล่น',
        },
        {
          label: 'ความพึงพอใจ',
          value:
            t?.avg_stars == null ? (
              '–'
            ) : (
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ color: C.green }}>
                  <Icon name="star" fill strokeWidth={0} />
                </span>
                {t.avg_stars.toFixed(1)} จาก 5
              </span>
            ),
          sub: t?.reviews ? `จาก ${fmt(t.reviews)} ความเห็น` : 'ยังไม่มีความเห็น',
        },
        {
          label: 'ส่วนลดที่ใช้ที่ร้าน',
          value: `${money(dash?.discounts.baht ?? 0)} บาท`,
          sub: `${fmt(dash?.discounts.count ?? 0)} ครั้ง`,
        },
      ]}
    />
  );
}
