import { Link } from 'react-router';
import { C, T, W } from '../_shared/ui';

export interface StationNameProps {
  to: string;
  name: string;
  sub: string;
}

export function StationName({ to, name, sub }: StationNameProps) {
  return (
    <>
      <Link to={to} style={{ fontWeight: W.strong, color: C.ink }}>
        {name}
      </Link>
      <div style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>{sub}</div>
    </>
  );
}

export interface ProblemProps {
  text: string;
}

export function Problem({ text }: ProblemProps) {
  if (!text) return <span style={{ color: C.muted }}>ไม่มี</span>;
  return <span style={{ fontWeight: W.strong, color: C.offFg, overflowWrap: 'anywhere' }}>{text}</span>;
}
