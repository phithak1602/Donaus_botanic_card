import type { AdminDashboard } from '@bcq/shared';
import { fmt } from '../AdminFinance/format';

export interface Matter {
  key: string;
  title: string;
  sub: string;
  action: string;
  to: string;
}

export function mattersOf({ alerts, busy_players }: Pick<AdminDashboard, 'alerts' | 'busy_players'>): Matter[] {
  const out: Matter[] = [];
  for (const s of alerts.crowded)
    out.push({
      key: `crowded-${s.station_id}`,
      title: `สถานี ${s.station_id} ${s.name} คนแน่น`,
      sub: `ตอนนี้มี ${fmt(s.now)} คน ${s.now > busy_players ? 'เกิน' : 'ถึง'}เกณฑ์ ${fmt(busy_players)} คน`,
      action: 'ดูสถานี',
      to: '/admin/stations',
    });
  for (const s of alerts.camera)
    out.push({
      key: `camera-${s.station_id}`,
      title: `สถานี ${s.station_id} กล้องมีปัญหา`,
      sub: `ผู้เล่น ${s.pct}% ต้องใช้เกมสำรอง`,
      action: 'ดูสถานี',
      to: '/admin/stations',
    });
  if (alerts.review_plays > 0)
    out.push({
      key: 'scores',
      title: `คะแนนผิดปกติ ${fmt(alerts.review_plays)} รายการ`,
      sub: 'พักไว้ ยังไม่ขึ้นอันดับ',
      action: 'ตรวจคะแนน',
      to: '/admin/review',
    });
  if (alerts.reported_names > 0)
    out.push({
      key: 'names',
      title: `ชื่อเล่นถูกรายงาน ${fmt(alerts.reported_names)} ชื่อ`,
      sub: 'ซ่อนจากอันดับระหว่างตรวจ',
      action: 'ตรวจชื่อ',
      to: '/admin/review?tab=name',
    });
  return out;
}
