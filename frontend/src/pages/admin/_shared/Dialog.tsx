import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './icons';
import { Button } from './kit/Button';
import { C, LAYER_SHADOW, RADIUS, SANS, T, W } from './ui';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  sub?: ReactNode;
  width?: number;
  busy?: boolean;
  children: ReactNode;
  labelledBy?: string;
}

const TOP = 'min(96px, 8vh)';

export function Dialog({
  open,
  onClose,
  title,
  sub,
  width = 480,
  busy = false,
  children,
  labelledBy = 'admin-dialog-title',
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="admin-dialog"
      aria-labelledby={labelledBy}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      style={{
        border: 'none',
        borderRadius: RADIUS.lg,
        padding: 28,
        margin: `${TOP} auto auto`,
        width: `min(${width}px, calc(100vw - 32px))`,
        maxWidth: 'none',
        maxHeight: `calc(100dvh / var(--page-scale, 1) - ${TOP} - 24px)`,
        boxSizing: 'border-box',
        background: C.card,
        color: C.label,
        fontFamily: SANS,
        fontSize: T.md,
        fontWeight: W.regular,
        lineHeight: 1.6,
        boxShadow: LAYER_SHADOW,
      }}
    >
      {open ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ flex: 1, minWidth: 0, paddingTop: 4 }}>
              <h2
                id={labelledBy}
                style={{ margin: 0, fontWeight: W.black, fontSize: T.lg, lineHeight: 1.6, color: C.ink }}
              >
                {title}
              </h2>
              {sub ? <div style={{ fontSize: T.md, lineHeight: 1.6, color: C.muted }}>{sub}</div> : null}
            </div>
            <button
              type="button"
              className="admin-close"
              aria-label="ปิด"
              title="ปิด"
              disabled={busy}
              onClick={onClose}
              style={{
                flex: 'none',
                width: 44,
                height: 44,
                padding: 0,
                border: 0,
                borderRadius: RADIUS.pill,
                background: C.fill,
                color: C.label,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: busy ? 'not-allowed' : 'pointer',
                opacity: busy ? 0.5 : 1,
              }}
            >
              <Icon name="close" />
            </button>
          </div>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  sub?: ReactNode;
  body: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  danger?: boolean;
  error?: ReactNode;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({
  open,
  title,
  sub,
  body,
  confirmLabel,
  busy,
  danger,
  error,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} title={title} sub={sub} busy={busy}>
      <div style={{ fontSize: T.md, lineHeight: 1.6, color: C.label }}>{body}</div>
      {error}
      <DialogActions>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          ยกเลิก
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} busy={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function DialogActions({ children }: { children: ReactNode }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
      {children}
    </div>
  );
}
