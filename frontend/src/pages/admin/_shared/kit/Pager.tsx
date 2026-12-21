import { useId, useState, type CSSProperties } from 'react';
import { Icon, type IconName } from '../icons';
import { C, NUM, RADIUS, T, field } from '../ui';
import { pageWindow } from './pageWindow';

export interface PagerProps {
  page: number;
  pages: number;
  onPage: (page: number) => void;
  total?: number;
  perPage?: number;
  unit?: string;
}

const cell = (on: boolean, off: boolean): CSSProperties => ({
  ...NUM,
  flex: 'none',
  width: 44,
  height: 44,
  padding: 0,
  border: 0,
  borderRadius: RADIUS.md,
  background: on ? C.green : 'transparent',
  color: on ? C.white : off ? C.disabled : C.label,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: T.md,
  lineHeight: 1.6,
  cursor: off ? 'default' : 'pointer',
});

const n = (v: number) => v.toLocaleString('en-US');

export function Pager({ page, pages, onPage, total, perPage, unit = 'รายการ' }: PagerProps) {
  const id = useId();
  const [typed, setTyped] = useState<string | null>(null);
  const last = Math.max(1, pages);
  const at = Math.min(last, Math.max(1, page));
  const jump = () => {
    if (typed === null) return;
    const to = Math.min(last, Math.max(1, parseInt(typed, 10) || at));
    setTyped(null);
    if (to !== at) onPage(to);
  };
  const arrow = (name: IconName, label: string, to: number, off: boolean) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={off}
      className="admin-page"
      onClick={() => onPage(to)}
      style={cell(false, off)}
    >
      <Icon name={name} />
    </button>
  );
  const first = perPage ? (at - 1) * perPage + 1 : 0;
  return (
    <div
      data-tour="pager"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px 24px',
        paddingTop: 20,
        borderTop: `1px solid ${C.line}`,
        fontSize: T.md,
        lineHeight: 1.6,
        color: C.label,
      }}
    >
      <span aria-live="polite" style={{ ...NUM, minWidth: 220 }}>
        {total !== undefined && perPage
          ? total
            ? `แสดง ${n(first)} ถึง ${n(Math.min(total, at * perPage))} จาก ${n(total)} ${unit}`
            : `ไม่มี${unit === 'คน' ? 'คน' : 'รายการ'}ให้แสดง`
          : null}
      </span>
      {last > 1 ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 24px' }}>
          <nav aria-label="เลือกหน้า" style={{ display: 'flex', gap: 4 }}>
            {arrow('first', 'หน้าแรก', 1, at === 1)}
            {arrow('chevronLeft', 'หน้าก่อน', at - 1, at === 1)}
            {pageWindow(at, last).map((p, i) =>
              p === null ? (
                <span key={`gap-${i}`} aria-hidden="true" className="admin-page-number" style={cell(false, true)}>
                  …
                </span>
              ) : (
                <button
                  key={p}
                  type="button"
                  aria-label={`หน้า ${p}`}
                  aria-current={p === at ? 'page' : undefined}
                  className="admin-page admin-page-number"
                  onClick={() => (p === at ? undefined : onPage(p))}
                  style={cell(p === at, false)}
                >
                  {p}
                </button>
              ),
            )}
            {arrow('chevronRight', 'หน้าถัดไป', at + 1, at === last)}
            {arrow('last', 'หน้าสุดท้าย', last, at === last)}
          </nav>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, whiteSpace: 'nowrap' }}>
            <label htmlFor={id}>ไปหน้า</label>
            <input
              id={id}
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              value={typed ?? String(at)}
              onChange={(e) => setTyped(e.target.value.replace(/\D/g, ''))}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                jump();
              }}
              onBlur={jump}
              style={{ ...field, ...NUM, width: 60, padding: '0 8px', textAlign: 'center' }}
            />
            <span style={NUM}>จาก {n(last)}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
