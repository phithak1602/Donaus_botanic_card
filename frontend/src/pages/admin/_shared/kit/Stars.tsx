import { C } from '../ui';

const STAR = 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.3l-5.9 3.2 1.2-6.5L2.5 9.4l6.6-.9z';

export interface StarsProps {
  value: number;
  size?: number;
}

export function Stars({ value, size = 18 }: StarsProps) {
  const full = Math.max(0, Math.min(5, Math.round(value)));
  return (
    <span role="img" aria-label={`${value} จาก 5 ดาว`} style={{ display: 'inline-flex', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flex: 'none' }}>
          <path d={STAR} fill={i <= full ? C.green : C.line} />
        </svg>
      ))}
    </span>
  );
}
