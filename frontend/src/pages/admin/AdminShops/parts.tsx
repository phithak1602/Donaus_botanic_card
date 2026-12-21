import { Fragment, useState, type CSSProperties, type ReactNode } from 'react';
import { DialogActions, Button, Segmented, TableWrap } from '../_shared/kit';
import { C, T, W } from '../_shared/ui';
import './tables.css';

export type Lang = 'th' | 'en' | 'zh';

export function LangSwitch({ value, onChange }: { value: Lang; onChange: (lang: Lang) => void }) {
  return (
    <div style={{ marginBottom: 12 }}>
      <Segmented<Lang>
        label="ภาษาที่กำลังแก้"
        value={value}
        onChange={onChange}
        options={[
          { value: 'th', label: 'ไทย' },
          { value: 'en', label: 'English' },
          { value: 'zh', label: '中文' },
        ]}
      />
    </div>
  );
}

export function ErrorSlot({ error }: { error: string | null }) {
  return (
    <div
      role={error ? 'alert' : undefined}
      style={{ minHeight: 23, color: C.danger, fontSize: T.sm, fontWeight: W.strong, lineHeight: 1.6 }}
    >
      {error}
    </div>
  );
}

export const pair: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
  gap: '0 12px',
};

export interface FormFootProps {
  error: string | null;
  submit: string;
  busy: boolean;
  onCancel: () => void;
  cancel?: string;
}

export function FormFoot({ error, submit, busy, onCancel, cancel = 'ยกเลิก' }: FormFootProps) {
  return (
    <div>
      <ErrorSlot error={error} />
      <div style={{ borderTop: `1px solid ${C.line}`, marginTop: 8, paddingTop: 16 }}>
        <DialogActions>
          <Button onClick={onCancel} disabled={busy}>
            {cancel}
          </Button>
          <Button type="submit" variant="primary" busy={busy}>
            {submit}
          </Button>
        </DialogActions>
      </div>
    </div>
  );
}

export function useSwitches(save: (id: number, next: boolean) => Promise<void>) {
  const [wanted, setWanted] = useState<Record<number, boolean>>({});
  const flip = async (id: number, next: boolean) => {
    if (id in wanted) return;
    setWanted((w) => ({ ...w, [id]: next }));
    try {
      await save(id, next);
    } finally {
      setWanted((w) => Object.fromEntries(Object.entries(w).filter(([k]) => Number(k) !== id)));
    }
  };
  return { shown: (id: number, saved: boolean) => wanted[id] ?? saved, flip };
}

export function FitTable({ label, minWidth, children }: { label: string; minWidth: number; children: ReactNode }) {
  return (
    <div className="shops-table">
      <TableWrap label={label} minWidth={minWidth}>
        {children}
      </TableWrap>
    </div>
  );
}

export function Facts({ items, waiting = false }: { items: string[]; waiting?: boolean }) {
  return (
    <div className="shops-facts" style={{ visibility: waiting ? 'hidden' : undefined }}>
      <Caption>
        {items.map((item, i) => (
          <Fragment key={i}>
            {i ? ' ' : null}
            <span style={{ display: 'inline-block', maxWidth: '100%' }}>{item}</span>
          </Fragment>
        ))}
      </Caption>
    </div>
  );
}

export function Caption({ children }: { children: ReactNode }) {
  return <div style={{ fontSize: T.sm, fontWeight: W.regular, color: C.muted, lineHeight: 1.6 }}>{children}</div>;
}
