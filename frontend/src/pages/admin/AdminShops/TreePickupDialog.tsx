import { useState, type FormEvent } from 'react';
import type { I18nText } from '@bcq/shared';
import { useSetTree } from '@/api/adminShops';
import { Dialog, Field, inputStyle } from '../_shared/kit';
import { shopErrorText } from './format';
import { FormFoot } from './parts';

export interface TreePickupDialogProps {
  enabled: boolean;
  pickup: I18nText;
  onClose: () => void;
  onDone: (message: string) => void;
}

const LANGS = [
  ['th', 'ไทย'],
  ['en', 'English'],
  ['zh', '中文'],
] as const;

export default function TreePickupDialog({ enabled, pickup, onClose, onDone }: TreePickupDialogProps) {
  const save = useSetTree();
  const [values, setValues] = useState<Record<'th' | 'en' | 'zh', string>>({
    th: pickup.th ?? '',
    en: pickup.en ?? '',
    zh: pickup.zh ?? '',
  });
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setFailed(null);
    try {
      await save.mutateAsync({
        enabled,
        pickup: { th: values.th.trim(), en: values.en.trim(), zh: values.zh.trim() },
      });
      onDone('บันทึกจุดรับต้นไม้แล้ว');
    } catch (err) {
      setFailed(shopErrorText(err));
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} busy={busy} width={520} title="แก้จุดรับต้นไม้" labelledBy="tree-dialog-title">
      <form onSubmit={(e) => void submit(e)} noValidate>
        {LANGS.map(([lang, label]) => (
          <Field key={lang} label={label} reserveError>
            <input
              aria-label={label}
              lang={lang}
              value={values[lang]}
              maxLength={120}
              disabled={busy}
              onChange={(e) => setValues({ ...values, [lang]: e.target.value })}
              style={inputStyle}
            />
          </Field>
        ))}
        <FormFoot error={failed} submit="บันทึกจุดรับต้นไม้" busy={busy} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
