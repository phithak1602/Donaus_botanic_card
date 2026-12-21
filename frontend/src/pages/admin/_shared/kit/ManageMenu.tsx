import { useCallback, useEffect, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import { Icon, type IconName } from '../icons';
import { C, POP_SHADOW, RADIUS } from '../ui';
import { useLayer } from './useLayer';

export interface ManageItem {
  label: string;
  icon: IconName;
  onSelect?: () => void;
  to?: string;
  danger?: boolean;
}

export interface ManageMenuProps {
  label: string;
  items: readonly ManageItem[];
}

const row = (danger?: boolean): CSSProperties => ({
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  width: '100%',
  height: 44,
  padding: '0 12px',
  border: 0,
  borderRadius: RADIUS.sm,
  boxSizing: 'border-box',
  background: 'transparent',
  color: danger ? C.offFg : C.ink,
  fontSize: 'inherit',
  lineHeight: 1.6,
  textAlign: 'left',
  textDecoration: 'none',
  whiteSpace: 'nowrap',
  cursor: 'pointer',
});

export function ManageMenu({ label, items }: ManageMenuProps) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { opener, layer, host, placed, style, refocus } = useLayer({
    open,
    onClose: close,
    align: 'end',
    closeOnScroll: true,
  });

  useEffect(() => {
    if (open && placed) layer.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }, [open, placed, layer]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const rows = [...(layer.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const n = rows.length;
    const next: Record<string, number> = {
      ArrowDown: (at + 1) % n,
      ArrowUp: (Math.max(at, 0) + n - 1) % n,
      Home: 0,
      End: n - 1,
    };
    if (next[e.key] !== undefined) {
      e.preventDefault();
      rows[next[e.key]]?.focus();
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') e.preventDefault();
      refocus();
      close();
    }
  };

  return (
    <>
      <button
        ref={opener}
        type="button"
        className="admin-dots"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (open || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
          e.preventDefault();
          setOpen(true);
        }}
        style={{
          width: 44,
          height: 44,
          padding: 0,
          border: 0,
          borderRadius: RADIUS.pill,
          background: 'transparent',
          color: C.label,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          verticalAlign: 'middle',
          cursor: 'pointer',
          transition: 'background-color 150ms',
        }}
      >
        <Icon name="dots" strokeWidth={3} />
      </button>
      {open
        ? createPortal(
            <div
              ref={layer}
              role="menu"
              aria-label={label}
              className="admin-layer"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={onKey}
              style={{ ...style, minWidth: 208, maxWidth: 'calc(100vw - 16px)', padding: 8, boxShadow: POP_SHADOW }}
            >
              {items.map((it) =>
                it.to ? (
                  <Link
                    key={it.label}
                    to={it.to}
                    role="menuitem"
                    tabIndex={-1}
                    className="admin-menu-row"
                    onClick={close}
                    style={row(it.danger)}
                  >
                    <Icon name={it.icon} />
                    {it.label}
                  </Link>
                ) : (
                  <button
                    key={it.label}
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    className="admin-menu-row"
                    onClick={() => {
                      refocus();
                      close();
                      it.onSelect?.();
                    }}
                    style={row(it.danger)}
                  >
                    <Icon name={it.icon} />
                    {it.label}
                  </button>
                ),
              )}
            </div>,
            host(),
          )
        : null}
    </>
  );
}
