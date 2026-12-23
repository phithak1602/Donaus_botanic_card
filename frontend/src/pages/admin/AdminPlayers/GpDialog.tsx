import { useState, type FormEvent } from 'react';
import type { AdminPlayerListRow } from '@bcq/shared';
import { useGpAdjust } from '@/api/adminFinance';
import { isApiError } from '@/api/client';
import { nameInText } from '../_shared/nameInText';
import { C, NUM, W } from '../_shared/ui';
import { Button, Dialog, Field, Segmented, inputStyle } from '../_shared/kit';
import ErrorNote from '../_shared/ErrorNote';
import { REASON_MIN, REASON_SHORT, num, playerError, who } from './text';

interface GpDialogProps {
  player: AdminPlayerListRow | null;
  max: number;
  onClose: () => void;
  onDone: (text: string) => void;
}

type Way = 'add' | 'take';

function gpError(e: unknown): string {
  if (isApiError(e, 'GP_NOT_ENOUGH')) return 'GP ที่มีอยู่ไม่พอให้ลด โหลดหน้านี้ใหม่เพื่อดูยอดล่าสุด';
  return playerError(e);
}

export default function GpDialog({ player, max, onClose, onDone }: GpDialogProps) {
  const adjust = useGpAdjust();
  const close = () => {
    onClose();
    adjust.reset();
  };
  const save = (delta: number, reason: string) => {
    if (!player || adjust.isPending) return;
    adjust.mutate(
      { id: player.id, body: { delta, reason } },
      {
        onSuccess: (r) => {
          close();
          onDone(`ปรับแต้มของ${nameInText(player.nickname)}แล้ว ตอนนี้มี ${num(r.player.gp)} GP`);
        },
      },
    );
  };
  return (
    <Dialog
      open={player !== null}
      title="ปรับแต้ม GP"
      sub={player ? who(player) : null}
      busy={adjust.isPending}
      onClose={close}
      labelledBy="players-gp-title"
    >
      {player ? (
        <GpForm
          gp={player.gp}
          max={max}
          busy={adjust.isPending}
          error={adjust.error ? gpError(adjust.error) : null}
          onSave={save}
        />
      ) : null}
    </Dialog>
  );
}

interface GpFormProps {
  gp: number;
  max: number;
  busy: boolean;
  error: string | null;
  onSave: (delta: number, reason: string) => void;
}

function GpForm({ gp, max, busy, error, onSave }: GpFormProps) {
  const [way, setWay] = useState<Way>('add');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState({ amount: false, reason: false });
  const n = Number(amount);
  const limitFor = (w: Way) => (w === 'take' ? Math.min(max, Math.max(0, gp)) : max);
  const capTo = (text: string, w: Way) => {
    const limit = limitFor(w);
    return limit > 0 && Number(text) > limit ? String(limit) : text;
  };
  const changeWay = (w: Way) => {
    setWay(w);
    setAmount((a) => capTo(a, w));
  };
  const limit = limitFor(way);
  const amountLabel =
    way === 'take' && limit < max ? `จำนวน GP (ไม่เกิน ${num(limit)} ที่มีอยู่)` : `จำนวน GP (ไม่เกิน ${num(max)} ต่อครั้ง)`;

  const amountError = !n
    ? 'ใส่จำนวน GP'
    : n > max
      ? `ไม่เกิน ${num(max)} GP ต่อครั้ง`
      : way === 'take' && n > gp
        ? `ลดได้ไม่เกิน ${num(Math.max(0, gp))} GP ที่มีอยู่`
        : null;
  const reasonError = reason.trim().length < REASON_MIN ? REASON_SHORT : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setChecked({ amount: true, reason: true });
    if (!amountError && !reasonError) onSave(way === 'add' ? n : -n, reason.trim());
  };

  return (
    <form noValidate onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
        <span>ตอนนี้มี</span>
        <span style={{ ...NUM, fontSize: 28, fontWeight: W.black, lineHeight: 1.4, color: C.ink }}>{num(gp)} GP</span>
      </div>
      <div style={{ display: 'grid' }}>
        <Segmented<Way>
          label="เพิ่มหรือลดแต้ม"
          value={way}
          onChange={changeWay}
          options={[
            { value: 'add', label: 'เพิ่มแต้ม' },
            { value: 'take', label: 'ลดแต้ม' },
          ]}
        />
      </div>
      <Field label={amountLabel} error={checked.amount ? amountError : null} reserveError style={{ gap: 4 }}>
        <input
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          value={amount}
          aria-invalid={checked.amount && amountError ? true : undefined}
          onChange={(e) => setAmount(capTo(e.target.value.replace(/\D/g, ''), way))}
          onBlur={() => amount && setChecked((c) => ({ ...c, amount: true }))}
          style={{ ...inputStyle, ...NUM, textAlign: 'right' }}
        />
      </Field>
      <Field label="เหตุผล" error={checked.reason ? reasonError : null} reserveError style={{ gap: 4 }}>
        <input
          autoComplete="off"
          maxLength={255}
          value={reason}
          aria-invalid={checked.reason && reasonError ? true : undefined}
          onChange={(e) => setReason(e.target.value)}
          onBlur={() => reason && setChecked((c) => ({ ...c, reason: true }))}
          style={inputStyle}
        />
      </Field>
      <div>
        <ErrorNote>{error}</ErrorNote>
        <Button type="submit" variant="primary" busy={busy} style={{ width: '100%', height: 48 }}>
          บันทึกการปรับแต้ม
        </Button>
      </div>
    </form>
  );
}
