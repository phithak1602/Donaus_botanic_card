import { useState } from 'react';
import type { AdminReviewPlay, AdminReviewPlayResult } from '@bcq/shared';
import { useDecidePlay } from '@/api/adminReview';
import { nameInText } from '../_shared/nameInText';
import { C, NUM } from '../_shared/ui';
import { Button, Dialog, Field, inputStyle } from '../_shared/kit';
import ErrorNote from '../_shared/ErrorNote';
import { flagText, num, reviewError, stationText } from './text';

interface VoidDialogProps {
  play: AdminReviewPlay | null;
  onClose: () => void;
  onDone: (play: AdminReviewPlay, result: AdminReviewPlayResult, text: string) => void;
}

const wide = { flex: '1 1 0', height: 48 };

export default function VoidDialog({ play, onClose, onDone }: VoidDialogProps) {
  const decide = useDecidePlay();
  const about = play ? `คะแนนของ${nameInText(play.player.nickname)}` : '';
  const close = () => {
    onClose();
    decide.reset();
  };
  const run = (note: string) => {
    if (!play || decide.isPending) return;
    decide.mutate(
      { id: play.id, body: { decision: 'void', note: note.trim() || null } },
      {
        onSuccess: (r) => {
          const gp = r.gp_reversed ? ` คืน ${num(r.gp_reversed)} GP` : '';
          close();
          onDone(play, r, `ตัด${about}แล้ว คะแนนรอบเหลือ ${num(r.run_score)}${gp}`);
        },
      },
    );
  };
  return (
    <Dialog
      open={play !== null}
      title="ตัดคะแนน"
      sub={play ? `${play.player.nickname} ${stationText(play)}` : null}
      busy={decide.isPending}
      onClose={close}
      labelledBy="review-void-title"
    >
      {play ? (
        <VoidForm
          play={play}
          busy={decide.isPending}
          error={decide.error ? reviewError(decide.error, about) : null}
          onCancel={close}
          onVoid={run}
        />
      ) : null}
    </Dialog>
  );
}

interface VoidFormProps {
  play: AdminReviewPlay;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onVoid: (note: string) => void;
}

function VoidForm({ play, busy, error, onCancel, onVoid }: VoidFormProps) {
  const [note, setNote] = useState('');
  return (
    <>
      <p style={{ margin: 0, color: C.ink }}>{flagText(play)}</p>
      <ul style={{ ...NUM, margin: 0, paddingLeft: 20 }}>
        <li>{`คะแนนรอบนี้จาก ${num(play.run.run_score)} เหลือ ${num(play.run.run_score_without)} แล้วขึ้นอันดับด้วยคะแนนใหม่`}</li>
        <li>{`หัก ${num(play.gp_awarded)} GP ที่ได้จากผลนี้ และโบนัสที่ไม่ครบเงื่อนไขแล้ว`}</li>
        <li>การ์ดกลับไปเป็นผลที่ดีที่สุดครั้งก่อน</li>
        <li>ตัดแล้วเปลี่ยนกลับไม่ได้</li>
      </ul>
      <Field label="บันทึกของผู้ตรวจ (ไม่ใส่ก็ได้)">
        <input
          autoComplete="off"
          maxLength={255}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          style={inputStyle}
        />
      </Field>
      <div>
        <ErrorNote>{error}</ErrorNote>
        <div style={{ display: 'flex', gap: 12 }}>
          <Button disabled={busy} onClick={onCancel} style={wide}>
            ยกเลิก
          </Button>
          <Button variant="danger" busy={busy} onClick={() => onVoid(note)} style={wide}>
            ตัดคะแนน
          </Button>
        </div>
      </div>
    </>
  );
}
