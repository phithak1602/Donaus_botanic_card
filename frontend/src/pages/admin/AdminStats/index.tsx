import { AdminShell, EmptyState, Panel } from '../_shared/kit';

export default function AdminStats() {
  return (
    <AdminShell active="stats" title="สถิติ">
      <Panel label="สถิติ">
        <EmptyState title="ยังไม่มีสถิติให้ดู" hint="จำนวนผู้เล่นแต่ละวัน ชั่วโมงที่คนเริ่มเล่น และตัวเลขของแต่ละสถานีจะแสดงที่นี่" />
      </Panel>
    </AdminShell>
  );
}
