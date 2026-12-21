import { describe, expect, it } from 'vitest';
import { dayColumns, hourColumns } from './series';

describe('columns of the statistics charts', () => {
  it('labels each day in Thai without the year', () => {
    const days = [
      { date: '2026-12-31', players: 2 },
      { date: '2027-01-01', players: 0 },
    ];
    expect(dayColumns({ from: '2026-12-31', to: '2027-01-01', days })).toEqual([
      { key: '2026-12-31', label: '31 ธ.ค.', value: 2 },
      { key: '2027-01-01', label: '1 ม.ค.', value: 0 },
    ]);
  });

  it('adds the year when the range is so long that the same day comes twice', () => {
    const days = [{ date: '2026-01-01', players: 1 }];
    expect(dayColumns({ from: '2026-01-01', to: '2027-01-01', days })[0].label).toBe('1 ม.ค. 2569');
    expect(dayColumns({ from: '2026-01-01', to: '2026-12-31', days })[0].label).toBe('1 ม.ค.');
  });

  it('shows 08 to 16 with zeros and grows when somebody starts earlier or later', () => {
    expect(hourColumns([{ hour: 10, runs: 12 }]).map((c) => [c.label, c.value])).toEqual([
      ['08', 0],
      ['09', 0],
      ['10', 12],
      ['11', 0],
      ['12', 0],
      ['13', 0],
      ['14', 0],
      ['15', 0],
      ['16', 0],
    ]);
    const wide = hourColumns([
      { hour: 6, runs: 1 },
      { hour: 18, runs: 2 },
    ]);
    expect([wide[0].label, wide.at(-1)?.label, wide.length]).toEqual(['06', '18', 13]);
  });
});
