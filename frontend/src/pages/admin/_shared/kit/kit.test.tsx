import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  Button,
  Card,
  EmptyState,
  Field,
  LoadError,
  PageHeader,
  Pill,
  Segmented,
  StatTile,
  TableWrap,
  Th,
} from './index';

afterEach(cleanup);

describe('Button', () => {
  it('keeps its label while busy and blocks a second press', () => {
    const onClick = vi.fn();
    render(
      <Button busy onClick={onClick}>
        บันทึกร้าน
      </Button>,
    );
    const b = screen.getByRole('button', { name: 'บันทึกร้าน' });
    expect((b as HTMLButtonElement).disabled).toBe(true);
    expect(b.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(b);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('is a plain button by default so it never submits a form by accident', () => {
    render(<Button>ยกเลิก</Button>);
    expect(screen.getByRole('button').getAttribute('type')).toBe('button');
  });
});

describe('Card', () => {
  it('names the section by its title', () => {
    render(<Card title="ร้านค้าที่ร่วมรายการ">x</Card>);
    expect(screen.getByRole('region', { name: 'ร้านค้าที่ร่วมรายการ' })).toBeTruthy();
  });
});

describe('PageHeader', () => {
  it('renders one page heading and announces the status line', () => {
    render(<PageHeader title="ภาพรวมวันนี้" status="อัปเดต 10:00 น." />);
    expect(screen.getByRole('heading', { level: 1, name: 'ภาพรวมวันนี้' })).toBeTruthy();
    expect(screen.getByText('อัปเดต 10:00 น.').getAttribute('aria-live')).toBe('polite');
  });
});

describe('Field', () => {
  it('puts the label above the control and announces an error', () => {
    render(
      <Field label="ชื่อร้าน" error="กรอกชื่อร้าน">
        <input />
      </Field>,
    );
    expect(screen.getByLabelText(/ชื่อร้าน/)).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('กรอกชื่อร้าน');
  });

  it('reserves the error line so the form does not jump', () => {
    const { container } = render(
      <Field label="ชื่อร้าน" reserveError>
        <input />
      </Field>,
    );
    expect(container.querySelectorAll('label > span')).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('states', () => {
  it('offers a retry when loading failed', () => {
    const onRetry = vi.fn();
    render(<LoadError error={new Error('x')} onRetry={onRetry} />);
    fireEvent.click(screen.getByRole('button', { name: 'ลองโหลดอีกครั้ง' }));
    expect(onRetry).toHaveBeenCalledOnce();
    expect(screen.getByRole('alert').textContent).toContain('ทำรายการไม่สำเร็จ');
  });

  it('says why a list is empty and what to do next', () => {
    render(<EmptyState title="ยังไม่มีร้านค้า" hint="เพิ่มร้านแรกได้จากปุ่มด้านบน" />);
    expect(screen.getByText('ยังไม่มีร้านค้า')).toBeTruthy();
    expect(screen.getByText('เพิ่มร้านแรกได้จากปุ่มด้านบน')).toBeTruthy();
  });

  it('hides the number while a stat is loading', () => {
    render(<StatTile label="ผู้เล่นวันนี้" value="120" loading />);
    expect(screen.queryByText('120')).toBeNull();
  });
});

describe('Pill and table', () => {
  it('shows status as text, not color alone', () => {
    render(<Pill tone="danger">ปิดอยู่</Pill>);
    expect(screen.getByText('ปิดอยู่')).toBeTruthy();
  });

  it('marks header cells as column headers', () => {
    render(
      <TableWrap label="ร้าน">
        <thead>
          <tr>
            <Th>ร้าน</Th>
          </tr>
        </thead>
      </TableWrap>,
    );
    expect(screen.getByRole('columnheader', { name: 'ร้าน' }).getAttribute('scope')).toBe('col');
    expect(screen.getByRole('table', { name: 'ร้าน' })).toBeTruthy();
  });
});

describe('Segmented', () => {
  it('reserves the count width before the counts arrive so the buttons do not grow', () => {
    const opts = (n?: number) => [
      { value: 'all', label: 'ทั้งหมด', count: n },
      { value: 'low', label: 'ต่ำ', count: n },
    ];
    const { rerender, container } = render(
      <Segmented label="ตัวกรอง" counted value="all" options={opts()} onChange={() => undefined} />,
    );
    const before = container.querySelectorAll('[data-count]');
    expect(before).toHaveLength(2);
    expect((before[0] as HTMLElement).style.minWidth).toBe('4ch');
    rerender(<Segmented label="ตัวกรอง" counted value="all" options={opts(120)} onChange={() => undefined} />);
    const after = container.querySelectorAll('[data-count]');
    expect(after[0].textContent).toBe('120');
    expect((after[0] as HTMLElement).style.minWidth).toBe('4ch');
  });
});
