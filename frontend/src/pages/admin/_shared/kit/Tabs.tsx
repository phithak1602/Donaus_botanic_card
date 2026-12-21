import { useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { C, NUM, SANS, T, W } from '../ui';

export interface TabItem<K extends string> {
  key: K;
  label: string;
  count?: number;
  to?: string;
}

export interface TabsProps<K extends string> {
  label: string;
  tabs: readonly TabItem<K>[];
  value: K;
  onChange?: (key: K) => void;
}

function look(on: boolean): CSSProperties {
  return {
    flex: 'none',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    height: 56,
    border: 0,
    boxSizing: 'border-box',
    borderRadius: '20px 20px 0 0',
    background: on ? C.white : C.line,
    color: on ? C.green : C.mutedOnGrey,
    fontFamily: SANS,
    fontSize: T.tab,
    fontWeight: W.strong,
    lineHeight: 1.6,
    textDecoration: 'none',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    transition: 'background-color 150ms, color 150ms',
  };
}

function inside<K extends string>(t: TabItem<K>): ReactNode {
  return (
    <>
      {t.label}
      {'count' in t ? (
        <span style={{ ...NUM, fontWeight: W.regular, minWidth: '1ch' }}>{t.count?.toLocaleString('en-US')}</span>
      ) : null}
    </>
  );
}

const cls = (on: boolean) => (on ? 'admin-tab on' : 'admin-tab');

export function Tabs<K extends string>({ label, tabs, value, onChange }: TabsProps<K>) {
  const list = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const box = list.current;
    const on = box?.querySelector<HTMLElement>('.on');
    if (!box || !on) return;
    const left = on.offsetLeft - box.offsetLeft;
    if (left < box.scrollLeft) box.scrollLeft = left;
    else if (left + on.offsetWidth > box.scrollLeft + box.clientWidth)
      box.scrollLeft = left + on.offsetWidth - box.clientWidth;
  }, [value]);

  if (tabs.some((t) => t.to))
    return (
      <nav aria-label={label} data-tour="tabs">
        <div ref={list} className="admin-tabs">
          {tabs.map((t) => (
            <Link
              key={t.key}
              to={t.to ?? ''}
              className={cls(t.key === value)}
              aria-current={t.key === value ? 'page' : undefined}
              style={look(t.key === value)}
            >
              {inside(t)}
            </Link>
          ))}
        </div>
      </nav>
    );

  const move = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = tabs.length;
    const next: Record<string, number> = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 };
    const to = next[e.key];
    if (to === undefined) return;
    e.preventDefault();
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus();
    onChange?.(tabs[to].key);
  };

  return (
    <div ref={list} role="tablist" aria-label={label} data-tour="tabs" className="admin-tabs">
      {tabs.map((t, i) => {
        const on = t.key === value;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            className={cls(on)}
            onClick={() => onChange?.(t.key)}
            onKeyDown={(e) => move(e, i)}
            style={look(on)}
          >
            {inside(t)}
          </button>
        );
      })}
    </div>
  );
}
