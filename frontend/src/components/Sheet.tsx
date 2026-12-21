import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { LANG_TAG, currentLang } from '@/i18n';
import { cream, forest, forestA, goldPill, goldRim, goldRimInner } from '@/theme/themeA';

const FONT = "Prompt, 'Noto Sans SC', sans-serif";
const INK = forest;

interface SheetProps {
  title: ReactNode;
  testId: string;
  onClose?: () => void;
  children: ReactNode;
}

export function Sheet({ title, testId, onClose, children }: SheetProps) {
  const { t } = useTranslation();
  const boxRef = useRef<HTMLDivElement>(null);
  const titleId = `${testId}-title`;

  useEffect(() => {
    boxRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!onClose) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid={testId}
      lang={LANG_TAG[currentLang()]}
      onClick={(e) => {
        if (onClose && e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        padding: 12,
        boxSizing: 'border-box',
        background: forestA(0.7),
        fontFamily: FONT,
        color: INK,
      }}
    >
      <div
        ref={boxRef}
        tabIndex={-1}
        style={{
          ...goldRim(28),
          outline: 'none',
          width: '100%',
          maxWidth: 456,
          maxHeight: '100%',
          display: 'flex',
          animation: 'pop .4s cubic-bezier(.3,1.6,.5,1) both',
        }}
      >
        <div
          style={{
            ...goldRimInner(28),
            overflowY: 'auto',
            flex: 1,
            minWidth: 0,
            boxSizing: 'border-box',
            padding: '18px 16px 16px',
            background: cream,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <h2 id={titleId} style={{ flex: 1, margin: 0, fontWeight: 800, fontSize: 24, lineHeight: 1.3 }}>
              {title}
            </h2>
            {onClose ? (
              <button
                type="button"
                aria-label={t('common_close')}
                data-testid={`${testId}-close`}
                onClick={onClose}
                style={{
                  width: 48,
                  height: 48,
                  flexShrink: 0,
                  margin: '-6px -4px 0 0',
                  ...goldPill,
                  borderRadius: 16,
                  color: INK,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 0,
                }}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            ) : null}
          </div>
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
