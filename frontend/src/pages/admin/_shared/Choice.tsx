import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { screenBox, viewSize } from '@/app/pageScale';
import { Icon } from './icons';
import { C, POP_SHADOW, RADIUS, SANS, T, field } from './ui';

export interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  group?: string;
  disabled?: boolean;
}

interface ChoiceProps<T extends string> {
  value: T;
  options: readonly ChoiceOption<T>[];
  onChange: (value: T) => void;
  label?: string;
  title?: string;
  disabled?: boolean;
  style?: CSSProperties;
}

interface Place {
  top?: number;
  bottom?: number;
  left: number;
  minWidth: number;
}

const LIST_MAX = 320;
const POPOVER = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;

export default function Choice<T extends string>({
  value,
  options,
  onChange,
  label,
  title,
  disabled = false,
  style,
}: ChoiceProps<T>) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<Place | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const current = options.findIndex((o) => o.value === value);
  const shown = current >= 0 ? options[current].label : '';

  const measure = useCallback(() => {
    if (!button.current) return;
    const r = screenBox(button.current);
    const view = viewSize().height;
    const below = view - r.bottom;
    const up = below < Math.min(LIST_MAX, options.length * 40 + 12) && r.top > below;
    setPlace(
      up
        ? { bottom: view - r.top + 4, left: r.left, minWidth: r.width }
        : { top: r.bottom + 4, left: r.left, minWidth: r.width },
    );
  }, [options.length]);

  const show = () => {
    if (disabled) return;
    setActive(Math.max(0, current));
    measure();
    setOpen(true);
  };

  const pick = (i: number) => {
    const o = options[i];
    if (o?.disabled) return;
    setOpen(false);
    if (o && o.value !== value) onChange(o.value);
  };

  useLayoutEffect(() => {
    const el = list.current;
    if (!open || !el) return;
    if (POPOVER && !el.matches(':popover-open')) el.showPopover();
    el.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!button.current?.contains(t) && !list.current?.contains(t)) setOpen(false);
    };
    document.addEventListener('mousedown', outside);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      document.removeEventListener('mousedown', outside);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open, measure]);

  useEffect(() => {
    if (open)
      list.current
        ?.querySelector<HTMLElement>(`#${CSS.escape(`${id}-${active}`)}`)
        ?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active, id]);

  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const last = options.length - 1;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        show();
      }
      return;
    }
    const moves: Record<string, () => number> = {
      ArrowDown: () => Math.min(last, active + 1),
      ArrowUp: () => Math.max(0, active - 1),
      Home: () => 0,
      End: () => last,
    };
    if (moves[e.key]) {
      e.preventDefault();
      setActive(moves[e.key]());
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pick(active);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const listId = `${id}-list`;
  return (
    <>
      <button
        ref={button}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        aria-label={label ? `${label}: ${shown}` : undefined}
        title={title}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKey}
        style={{
          ...field,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          textAlign: 'left',
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.5 : 1,
          ...style,
        }}
      >
        <span
          style={{ minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: 1.6 }}
        >
          {shown}
        </span>
        <span aria-hidden="true" style={{ flexShrink: 0 }}>
          <Icon name="chevronDown" size={18} />
        </span>
      </button>
      {open && place ? (
        <ul
          ref={list}
          id={listId}
          role="listbox"
          aria-label={label}
          popover={POPOVER ? 'manual' : undefined}
          onClick={(e) => e.preventDefault()}
          style={{
            position: 'fixed',
            inset: 'auto',
            top: place.top,
            bottom: place.bottom,
            left: place.left,
            minWidth: place.minWidth,
            maxHeight: LIST_MAX,
            overflowY: 'auto',
            margin: 0,
            padding: 6,
            listStyle: 'none',
            border: 'none',
            background: C.card,
            borderRadius: RADIUS.md,
            boxShadow: POP_SHADOW,
            boxSizing: 'border-box',
            zIndex: 50,
            fontFamily: SANS,
          }}
        >
          {options.map((o, i) => (
            <Row
              key={`${o.group ?? ''}:${o.value}`}
              option={o}
              header={o.group && o.group !== options[i - 1]?.group ? o.group : null}
              id={`${id}-${i}`}
              selected={i === current}
              active={i === active}
              onPick={() => pick(i)}
              onHover={() => setActive(i)}
            />
          ))}
        </ul>
      ) : null}
    </>
  );
}

interface RowProps<T extends string> {
  option: ChoiceOption<T>;
  header: string | null;
  id: string;
  selected: boolean;
  active: boolean;
  onPick: () => void;
  onHover: () => void;
}

function Row<T extends string>({ option, header, id, selected, active, onPick, onHover }: RowProps<T>) {
  return (
    <>
      {header ? (
        <li role="presentation" style={{ padding: '8px 12px 2px', fontSize: T.xs, color: C.muted, lineHeight: 1.6 }}>
          {header}
        </li>
      ) : null}
      <li
        id={id}
        role="option"
        aria-selected={selected}
        aria-disabled={option.disabled || undefined}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onPick}
        onMouseEnter={onHover}
        style={{
          minHeight: 40,
          display: 'flex',
          alignItems: 'center',
          padding: '0 12px',
          borderRadius: RADIUS.sm,
          background: selected ? (active ? C.okBgActive : C.okBg) : active ? C.fill : 'transparent',
          fontSize: T.md,
          lineHeight: 1.6,
          color: option.disabled ? C.muted : C.ink,
          cursor: option.disabled ? 'not-allowed' : 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        {option.label}
      </li>
    </>
  );
}
