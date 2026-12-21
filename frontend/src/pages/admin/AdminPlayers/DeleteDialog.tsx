import { useState, type FormEvent } from 'react';
import type { AdminPlayerListRow } from '@bcq/shared';
import { useDeletePlayers } from '@/api/adminPlayers';
import { isApiError } from '@/api/client';
import { C, NUM } from '../_shared/ui';
import { Button, Dialog, Field, inputStyle } from '../_shared/kit';
import ErrorNote from '../_shared/ErrorNote';
import { REASON_MIN, REASON_SHORT, nameList, num, playerError } from './text';

interface DeleteDialogProps {
  open: boolean;
  players: AdminPlayerListRow[];
  onClose: () => void;
  onDone: (text: string) => void;
}

function deleteError(e: unknown): string {
  if (isApiError(e, 'PLAYER_NOT_FOUND')) return 'มีคนในรายการถูกลบไปก่อนแล้ว ยังไม่ได้ลบใคร โหลดหน้านี้ใหม่แล้วเลือกอีกครั้ง';
  return playerError(e);
}

const wide = { flex: '1 1 0', height: 48 };

export default function DeleteDialog({ open, players, onClose, onDone }: DeleteDialogProps) {
  const remove = useDeletePlayers();
  const close = () => {
    onClose();
    remove.reset();
  };
  const run = (reason: string) => {
    if (remove.isPending) return;
    remove.mutate(
      { ids: players.map((p) => p.id), reason },
      {
        onSuccess: (r) => {
          close();
          onDone(`ลบผู้เล่น ${num(r.deleted)} คนแล้ว`);
        },
      },
    );
  };
  return (
    <Dialog
      open={open}
      title={`ลบผู้เล่น ${num(players.length)} คน`}
      sub={nameList(players.map((p) => p.nickname))}
      busy={remove.isPending}
      onClose={close}
      labelledBy="players-delete-title"
    >
      <DeleteForm
        players={players}
        busy={remove.isPending}
        error={remove.error ? deleteError(remove.error) : null}
        onCancel={close}
        onDelete={run}
      />
    </Dialog>
  );
}

interface DeleteFormProps {
  players: AdminPlayerListRow[];
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onDelete: (reason: string) => void;
}

function DeleteForm({ players, busy, error, onCancel, onDelete }: DeleteFormProps) {
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(false);
  const gp = players.reduce((sum, p) => sum + Math.max(0, p.gp), 0);
  const reasonError = reason.trim().length < REASON_MIN ? REASON_SHORT : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setChecked(true);
    if (!reasonError) onDelete(reason.trim());
  };

  return (
    <form noValidate onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <p style={{ ...NUM, margin: 0, color: C.ink }}>
        {`ชื่อ เบอร์โทร PIN และความเห็นจะถูกลบ ผู้เล่นใช้การ์ด${gp ? `และ GP ${num(gp)} แต้มที่เหลือ` : 'ที่สะสมไว้'}ไม่ได้อีก `}
        <span style={{ display: 'inline-block' }}>และกู้คืนไม่ได้</span>
      </p>
      <p style={{ margin: 0 }}>ผลการเล่นยังนับในสถิติ แต่ไม่ขึ้นชื่อ ถ้าอยากเล่นอีก สมัครใหม่ด้วยเบอร์เดิมได้</p>
      <Field label="เหตุผล" error={checked ? reasonError : null} reserveError style={{ gap: 4 }}>
        <input
          autoComplete="off"
          maxLength={255}
          value={reason}
          aria-invalid={checked && reasonError ? true : undefined}
          onChange={(e) => setReason(e.target.value)}
          onBlur={() => reason && setChecked(true)}
          style={inputStyle}
        />
      </Field>
      <div>
        <ErrorNote>{error}</ErrorNote>
        <div style={{ display: 'flex', gap: 12 }}>
          <Button disabled={busy} onClick={onCancel} style={wide}>
            ยกเลิก
          </Button>
          <Button type="submit" variant="danger" busy={busy} style={wide}>
            {`ลบ ${num(players.length)} คน`}
          </Button>
        </div>
      </div>
    </form>
  );
}
