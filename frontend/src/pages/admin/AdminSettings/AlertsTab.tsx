import type { AlertNumbers } from './checks';
import { Grid, Group, NumberField } from './fields';

export interface AlertsTabProps {
  value: AlertNumbers;
  onChange: (value: AlertNumbers) => void;
}

export default function AlertsTab({ value, onChange }: AlertsTabProps) {
  return (
    <>
      <Group first title="สถานีแน่น" note="ถึงจำนวนนี้ ช่อง อยู่ตอนนี้ ในหน้าสถิติเป็นตัวแดง และสถานีนั้นขึ้นใน ต้องดูแล ที่หน้าภาพรวม">
        <Grid columns={3}>
          <NumberField
            id="admin.busy_players"
            label="เตือนว่าแน่นเมื่อมี"
            unit="คน"
            value={value.busy_players}
            onChange={(n) => onChange({ ...value, busy_players: n })}
          />
        </Grid>
      </Group>
      <Group title="กล้องมีปัญหา" note="เตือนเมื่อผู้เล่นต้องใช้เกมสำรองบ่อย">
        <Grid columns={3}>
          <NumberField
            id="admin.camera_issue_pct"
            label="เตือนเมื่อใช้เกมสำรองเกิน"
            unit="%"
            value={value.camera_issue_pct}
            onChange={(n) => onChange({ ...value, camera_issue_pct: n })}
          />
          <NumberField
            id="admin.camera_issue_min_plays"
            label="นับเมื่อเล่นวันนี้อย่างน้อย"
            unit="ครั้ง"
            value={value.camera_issue_min_plays}
            onChange={(n) => onChange({ ...value, camera_issue_min_plays: n })}
          />
        </Grid>
      </Group>
    </>
  );
}
