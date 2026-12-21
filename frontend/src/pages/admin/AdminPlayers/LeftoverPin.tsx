import { useState, type ReactNode } from 'react';
import { useClearPin, usePhonePin } from '@/api/adminPlayers';
import { errorText } from '../_shared/ui';
import { Button, ConfirmDialog, EmptyState } from '../_shared/kit';
import ErrorNote from '../_shared/ErrorNote';

interface LeftoverPinProps {
  phone: string;
  fallback: ReactNode;
  onToast: (kind: 'ok' | 'err', text: string) => void;
}

export default function LeftoverPin({ phone, fallback, onToast }: LeftoverPinProps) {
  const found = usePhonePin(phone);
  const clear = useClearPin();
  const [asking, setAsking] = useState(false);
  const pin = found.isError ? undefined : found.data;
  if (!pin || pin.players.length) return fallback;
  const close = () => {
    setAsking(false);
    clear.reset();
  };
  return (
    <>
      <EmptyState
        title="เบอร์นี้ยังไม่มีผู้เล่น มีแต่ PIN ที่ตั้งค้างไว้"
        hint="ถ้าเจ้าของเบอร์จำ PIN ไม่ได้ ล้าง PIN ก่อน แล้วให้สมัครใหม่"
        action={
          <Button aria-haspopup="dialog" onClick={() => setAsking(true)}>
            ล้าง PIN
          </Button>
        }
      />
      <ConfirmDialog
        open={asking}
        title="ล้าง PIN"
        sub={`เบอร์ ${pin.phone_masked}`}
        body="PIN เดิมของเบอร์นี้จะใช้ไม่ได้ เจ้าของเบอร์สมัครใหม่และตั้ง PIN เองได้ทันที"
        confirmLabel="ล้าง PIN"
        busy={clear.isPending}
        error={<ErrorNote>{clear.error ? errorText(clear.error) : null}</ErrorNote>}
        onClose={close}
        onConfirm={() =>
          clear.mutate(phone, {
            onSuccess: () => {
              onToast('ok', 'ล้าง PIN แล้ว เจ้าของเบอร์สมัครใหม่ได้');
              close();
            },
          })
        }
      />
    </>
  );
}
