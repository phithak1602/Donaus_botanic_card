import type { AdminPlayerListRow } from '@bcq/shared';
import { useTempPin } from '@/api/adminPlayers';
import { C, NUM, T, W, clockText } from '../_shared/ui';
import { Button, Dialog } from '../_shared/kit';
import ErrorNote from '../_shared/ErrorNote';
import { num, playerError, who } from './text';

interface TempPinDialogProps {
  player: AdminPlayerListRow | null;
  onClose: () => void;
}

const line = { margin: 0 };

export default function TempPinDialog({ player, onClose }: TempPinDialogProps) {
  const issue = useTempPin();
  const code = issue.data;
  const close = () => {
    onClose();
    issue.reset();
  };
  return (
    <Dialog
      open={player !== null}
      title="ออกรหัสชั่วคราว"
      sub={player ? who(player) : null}
      busy={issue.isPending}
      onClose={close}
      labelledBy="players-pin-title"
    >
      {code ? (
        <>
          <div role="status">
            <div style={{ ...NUM, fontSize: 48, fontWeight: W.black, lineHeight: 1.4, color: C.ink }}>
              {code.temp_code}
            </div>
            <div style={{ fontWeight: W.strong, color: C.ink }}>ใช้ได้ถึง {clockText(code.expires_at)} น.</div>
          </div>
          <p style={line}>ให้ผู้เล่นใส่รหัสนี้ในช่อง PIN ที่หน้าเข้าสู่ระบบ แล้วตั้ง PIN ใหม่</p>
          <p style={{ ...line, fontSize: T.sm, color: C.muted }}>รหัสนี้แสดงครั้งเดียว ปิดแล้วดูซ้ำไม่ได้</p>
          <Button onClick={close} style={{ width: '100%', height: 48 }}>
            เสร็จแล้ว
          </Button>
        </>
      ) : (
        <>
          <p style={line}>ใช้เมื่อผู้เล่นลืม PIN รหัสมีอายุ 15 นาที ผู้เล่นใช้รหัสนี้เข้าเกม แล้วตั้ง PIN ใหม่เอง</p>
          {player && player.phone_players > 1 ? (
            <p style={{ ...line, fontWeight: W.strong, color: C.ink }}>
              มีผู้เล่น {num(player.phone_players)} คนใช้เบอร์นี้ร่วมกัน ทุกคนต้องใช้ PIN ใหม่ที่ตั้งครั้งนี้
            </p>
          ) : null}
          <div>
            <ErrorNote>{issue.error ? playerError(issue.error) : null}</ErrorNote>
            <Button
              variant="primary"
              busy={issue.isPending}
              onClick={() => player && issue.mutate(player.id)}
              style={{ width: '100%', height: 48 }}
            >
              ออกรหัส
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
