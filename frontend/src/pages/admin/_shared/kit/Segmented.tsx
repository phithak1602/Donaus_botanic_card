import { C, NUM, RADIUS, SANS, SEG_SHADOW, T, W } from '../ui';

export interface SegmentedOption<V extends string> {
  value: V;
  label: string;
  count?: number;
}

export interface SegmentedProps<V extends string> {
  label: string;
  value: V;
  options: SegmentedOption<V>[];
  onChange: (value: V) => void;
  surface?: 'card' | 'page';
}

export function Segmented<V extends string>({ label, value, options, onChange, surface = 'card' }: SegmentedProps<V>) {
  const page = surface === 'page';
  return (
    <div
      role="group"
      aria-label={label}
      style={{
        display: 'inline-flex',
        flexWrap: 'wrap',
        gap: 4,
        padding: 4,
        borderRadius: RADIUS.md,
        background: page ? C.white : C.bg,
      }}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            className="admin-seg"
            onClick={() => onChange(o.value)}
            style={{
              height: 36,
              padding: '0 14px',
              border: 0,
              borderRadius: RADIUS.sm,
              background: on ? (page ? C.menuOnBg : C.white) : 'transparent',
              boxShadow: on && !page ? SEG_SHADOW : 'none',
              color: on ? C.green : C.label,
              fontFamily: SANS,
              fontWeight: W.strong,
              fontSize: T.sm,
              lineHeight: 1.6,
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              transition: 'background-color 150ms, color 150ms',
            }}
          >
            {o.label}
            {o.count == null ? null : (
              <>
                {' '}
                <span style={{ color: on ? C.green : C.muted, ...NUM }}>{o.count.toLocaleString('en-US')}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
