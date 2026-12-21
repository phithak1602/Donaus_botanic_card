import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DayField from './DayField';

afterEach(cleanup);

describe('DayField', () => {
  it('shows a Buddhist date and reports the picked day', () => {
    const pick = vi.fn();
    render(<DayField label="วันเริ่ม" value="2026-12-01" onChange={pick} />);
    fireEvent.click(screen.getByRole('button', { name: 'วันเริ่ม 1 ธ.ค. 2569' }));
    fireEvent.click(screen.getByRole('button', { name: 'เดือนถัดไป' }));
    fireEvent.click(screen.getByRole('button', { name: '15 ม.ค. 2570' }));
    expect(pick).toHaveBeenCalledWith('2027-01-15');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does not offer a day before the earliest one', () => {
    render(<DayField label="วันจบ" value="2026-12-20" min="2026-12-10" onChange={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: /^วันจบ/ }));
    expect((screen.getByRole('button', { name: '9 ธ.ค. 2569' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: '10 ธ.ค. 2569' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('asks for a day when it is empty', () => {
    render(<DayField label="วันเริ่ม" value="" onChange={() => undefined} />);
    expect(screen.getByRole('button', { name: 'วันเริ่ม เลือกวัน' })).toBeTruthy();
  });
});
