import Choice from '../_shared/Choice';
import { Segmented, type DateRange } from '../_shared/kit';
import { C, T, W, thaiDate } from '../_shared/ui';
import { daysOf } from './series';

const CHIPS = 14;
const ALL = 'all';

interface DayPickerProps {
  range: DateRange;
  value: string | null;
  onChange: (day: string | null) => void;
}

export default function DayPicker({ range, value, onChange }: DayPickerProps) {
  const days = daysOf(range);
  if (days.length < 2) return null;
  const withYear = range.from.slice(0, 4) !== range.to.slice(0, 4);
  const options = [{ value: ALL, label: 'ทุกวัน' }, ...days.map((d) => ({ value: d, label: thaiDate(d, withYear) }))];
  const pick = (v: string) => onChange(v === ALL ? null : v);
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 12px' }}>
      <span style={{ fontSize: T.sm, fontWeight: W.strong, lineHeight: 1.6, color: C.muted }}>ดูของวัน</span>
      {days.length <= CHIPS ? (
        <Segmented label="ดูของวัน" value={value ?? ALL} options={options} onChange={pick} />
      ) : (
        <Choice label="ดูของวัน" value={value ?? ALL} options={options} onChange={pick} style={{ width: 200 }} />
      )}
    </div>
  );
}
