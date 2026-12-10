// Modal dialog of the back office (native <dialog>: focus trap, Esc to close, top layer).
// Used for confirmations (rotate QR codes, close a station) and small forms.
import { useEffect, useRef, type ReactNode } from 'react';
import { C, HEAD, SANS, btnOutline, btnPrimary } from './ui';

const BACKDROP_CSS = '.admin-dialog::backdrop{background:rgba(27,59,43,.45)}';

export function Dialog({
  open,
  onClose,
  title,
  children,
  labelledBy = 'admin-dialog-title',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  labelledBy?: string;
}) {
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
        onClose();
      }}
      style={{
        border: 'none',
        borderRadius: 16,
        padding: 24,
        width: 'min(440px, calc(100vw - 48px))',
        boxSizing: 'border-box',
        background: C.card,
        color: C.ink,
        fontFamily: SANS,
        boxShadow: '0 10px 30px rgba(27, 59, 43, 0.18)',
      }}
    >
      <style>{BACKDROP_CSS}</style>
      {open ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 id={labelledBy} style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 18 }}>
            {title}
          </h2>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}

/** Yes/no confirmation; `danger` paints the confirm button red. */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  busy,
  danger,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  danger?: boolean;
  error?: ReactNode;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <div style={{ fontSize: 15, lineHeight: 1.55, color: C.label }}>{body}</div>
      {error}
      <DialogActions>
        <button type="button" onClick={onClose} style={btnOutline}>
          ยกเลิก
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          style={{ ...btnPrimary, background: danger ? C.danger : C.ink, opacity: busy ? 0.6 : 1 }}
        >
          {busy ? 'กำลังทำรายการ…' : confirmLabel}
        </button>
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
