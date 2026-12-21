const LABEL_CHAR = 8;
const VALUE_CHAR = 9;
const BAR_MAX = 72;

export interface ColumnScale {
  slot: number;
  bar: number;
  labelWidth: number;
  showsLabel: (index: number) => boolean;
  showsValues: boolean;
}

export function columnScale(count: number, width: number, labelChars: number, valueChars: number): ColumnScale {
  const slot = width / Math.max(1, count);
  const gap = slot >= 6 ? Math.min(10, Math.max(2, slot * 0.18)) : slot * 0.2;
  const labelWidth = labelChars * LABEL_CHAR;
  const every = slot >= labelWidth ? 1 : Math.ceil((labelWidth * 1.5 + 8) / slot);
  return {
    slot,
    bar: Math.min(BAR_MAX, slot - gap),
    labelWidth,
    showsLabel: (index) => (count - 1 - index) % every === 0,
    showsValues: slot >= valueChars * VALUE_CHAR + 4,
  };
}
