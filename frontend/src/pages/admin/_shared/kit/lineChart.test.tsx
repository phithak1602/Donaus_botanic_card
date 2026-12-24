import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { LineChart } from './index';
import { lineTicks } from './LineChart';

afterEach(cleanup);

const items = [
  { key: 'a', label: '19 ธ.ค.', value: 4 },
  { key: 'b', label: '20 ธ.ค.', value: 0 },
  { key: 'c', label: '21 ธ.ค.', value: 9 },
];

describe('LineChart', () => {
  it('gives screen readers the numbers as a table', () => {
    render(<LineChart label="ผู้เล่นแต่ละวัน" items={items} format={(n) => `${n} คน`} />);
    const table = screen.getByRole('table', { name: 'ผู้เล่นแต่ละวัน' });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(table.textContent).toContain('9 คน');
    expect(table.parentElement?.className).toBe('sr-only');
  });

  it('draws one line through every point', () => {
    const { container } = render(<LineChart label="ก" items={items} />);
    const line = container.querySelector('[data-line]');
    expect(line?.getAttribute('d')?.match(/[ML]/g)).toHaveLength(3);
  });

  it('tells the value of a point on focus and with the arrow keys', () => {
    render(<LineChart label="ผู้เล่นแต่ละวัน" items={items} />);
    const chart = screen.getByRole('group', { name: /ผู้เล่นแต่ละวัน/ });
    act(() => chart.focus());
    expect(screen.getByRole('status').textContent).toBe('21 ธ.ค. 9');
    fireEvent.keyDown(chart, { key: 'ArrowLeft' });
    expect(screen.getByRole('status').textContent).toBe('20 ธ.ค. 0');
    fireEvent.keyDown(chart, { key: 'Home' });
    expect(screen.getByRole('status').textContent).toBe('19 ธ.ค. 4');
    act(() => chart.blur());
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('picks a point by click or Enter and marks the picked one', () => {
    const picked: string[] = [];
    const { container, rerender } = render(
      <LineChart label="ผู้เล่นแต่ละวัน" items={items} onPick={(k) => picked.push(k)} />,
    );
    const chart = screen.getByRole('group', { name: /ผู้เล่นแต่ละวัน/ });
    act(() => chart.focus());
    fireEvent.keyDown(chart, { key: 'Home' });
    fireEvent.keyDown(chart, { key: 'Enter' });
    expect(picked).toEqual(['a']);
    fireEvent.click(chart);
    expect(picked).toEqual(['a', 'a']);
    expect(container.querySelector('[data-selected]')).toBeNull();
    rerender(<LineChart label="ผู้เล่นแต่ละวัน" items={items} selected="b" onPick={(k) => picked.push(k)} />);
    expect(container.querySelector('[data-selected]')?.getAttribute('data-selected')).toBe('b');
  });

  it('says how to pick a point only when picking is possible', () => {
    const { rerender } = render(<LineChart label="ก" items={items} />);
    expect(screen.getByRole('group').getAttribute('aria-label')).not.toMatch(/Enter/);
    rerender(<LineChart label="ก" items={items} onPick={() => undefined} />);
    expect(screen.getByRole('group').getAttribute('aria-label')).toMatch(/Enter/);
  });

  it('names each point in the tooltip and the table with its own wording', () => {
    render(<LineChart label="ก" items={items} tipLabel={(it) => `${it.label} ทุกวัน`} format={(n) => `${n} คน`} />);
    const chart = screen.getByRole('group', { name: /ก/ });
    act(() => chart.focus());
    expect(screen.getByRole('status').textContent).toBe('21 ธ.ค. ทุกวัน 9 คน');
    expect(
      within(screen.getByRole('table', { name: 'ก' })).getByRole('row', { name: '19 ธ.ค. ทุกวัน 4 คน' }),
    ).toBeTruthy();
  });

  it('labels only the highest point', () => {
    const { container } = render(<LineChart label="ก" items={items} />);
    const peaks = [...container.querySelectorAll('[data-peak]')];
    expect(peaks.map((e) => e.getAttribute('data-peak'))).toEqual(['c']);
    expect(peaks[0].textContent).toBe('9');
  });

  it('labels no point when every value is zero', () => {
    const { container } = render(<LineChart label="ก" items={items.map((x) => ({ ...x, value: 0 }))} />);
    expect(container.querySelectorAll('[data-peak]')).toHaveLength(0);
  });

  it('draws a single point without a line', () => {
    const { container } = render(<LineChart label="ก" items={[items[2]]} />);
    expect(container.querySelector('[data-line]')?.getAttribute('d')).toMatch(/^M[^L]*$/);
    expect(container.querySelectorAll('[data-peak]')).toHaveLength(1);
  });
});

describe('lineTicks', () => {
  it('steps in round numbers up to at least the highest value', () => {
    expect(lineTicks(25)).toEqual([0, 10, 20, 30]);
    expect(lineTicks(9)).toEqual([0, 5, 10]);
    expect(lineTicks(3)).toEqual([0, 1, 2, 3]);
    expect(lineTicks(140)).toEqual([0, 50, 100, 150]);
  });

  it('still gives a scale when nothing was played', () => {
    expect(lineTicks(0)).toEqual([0, 1]);
  });
});
