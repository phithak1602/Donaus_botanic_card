import { C, NUM, RADIUS, SANS, T, W } from '../ui';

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
  counted?: boolean;
}

export function Segmented<V extends string>({ label, value, options, onChange, counted = false }: SegmentedProps<V>) {
  return (
    <div
      role="group"
      aria-label={label}
      style={{
        display: 'inline-flex',
        flexWrap: 'wrap',
        gap: '8px 4px',
        padding: 4,
        borderRadius: RADIUS.md,
        background: C.line,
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
              flex: '1 1 auto',
              height: 36,
              padding: '0 16px',
              border: 0,
              borderRadius: 9,
              background: on ? C.white : 'transparent',
              color: on ? C.ink : C.mutedOnGrey,
              fontFamily: SANS,
              fontWeight: W.strong,
              fontSize: T.md,
              lineHeight: 1.6,
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              transition: 'background-color 150ms, color 150ms',
            }}
          >
            {o.label}
            {counted ? (
              <>
                {' '}
                <span data-count="" style={{ display: 'inline-block', minWidth: '4ch', textAlign: 'left', ...NUM }}>
                  {o.count == null ? '' : o.count.toLocaleString('en-US')}
                </span>
              </>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
