import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import GuideTour, { markTourSeen, tourSeen, type TourTheme } from './GuideTour';

const THEME: TourTheme = {
  font: 'sans-serif',
  ink: '#000',
  muted: '#555',
  surface: '#fff',
  accent: '#060',
  accentText: '#fff',
  line: '#ccc',
  scrim: 'rgba(0,0,0,.5)',
  ring: '#ff0',
  radius: 12,
  border: '1px solid #ccc',
  shadow: 'none',
  buttonRadius: 8,
  buttonHeight: 44,
  titleSize: 18,
  bodySize: 16,
  weight: 700,
  titleWeight: 800,
  prefer: ['below', 'above'],
};

const LABELS = {
  next: 'ถัดไป',
  back: 'ย้อนกลับ',
  skip: 'ข้าม',
  done: 'เสร็จ',
  stepOf: (n: number, total: number) => `ขั้น ${n} จาก ${total}`,
};

const STEPS = [
  { target: 'a', title: 'หนึ่ง', body: 'จุดแรก' },
  { target: 'missing', title: 'หาย', body: 'ไม่มีบนหน้า' },
  { target: 'b', title: 'สอง', body: 'จุดที่สอง' },
];

function Page({ open, onClose }: { open: boolean; onClose: (finished: boolean) => void }) {
  return (
    <div>
      <button data-tour="a">ก</button>
      <button data-tour="b">ข</button>
      <GuideTour steps={STEPS} open={open} onClose={onClose} theme={THEME} labels={LABELS} />
    </div>
  );
}

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('GuideTour', () => {
  it('puts the theme class on the portal root', () => {
    render(
      <div>
        <button data-tour="a">ก</button>
        <GuideTour
          steps={STEPS}
          open
          onClose={() => undefined}
          theme={{ ...THEME, className: 'x-root' }}
          labels={LABELS}
        />
      </div>,
    );
    expect(screen.getByRole('dialog').parentElement?.className).toBe('x-root');
  });

  it('shows nothing while closed', () => {
    render(<Page open={false} onClose={() => undefined} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('walks only the steps whose target is on the page, then reports finished', () => {
    const onClose = vi.fn();
    render(<Page open onClose={onClose} />);
    expect(screen.getByText('ขั้น 1 จาก 2')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'หนึ่ง' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'ย้อนกลับ' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: 'ถัดไป' }));
    expect(screen.getByText('ขั้น 2 จาก 2')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'สอง' })).toBeTruthy();
    expect(screen.queryByText('หาย')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'ย้อนกลับ' }));
    expect(screen.getByRole('heading', { name: 'หนึ่ง' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ถัดไป' }));
    fireEvent.click(screen.getByRole('button', { name: 'เสร็จ' }));
    expect(onClose).toHaveBeenCalledWith(true);
  });

  it('skip and Escape close without finishing', () => {
    const onClose = vi.fn();
    render(<Page open onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'ข้าม' }));
    expect(onClose).toHaveBeenLastCalledWith(false);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('closes as finished when no target is on the page', () => {
    const onClose = vi.fn();
    render(
      <GuideTour
        steps={[{ target: 'none', title: 'x', body: 'y' }]}
        open
        onClose={onClose}
        theme={THEME}
        labels={LABELS}
      />,
    );
    expect(onClose).toHaveBeenCalledWith(true);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('remembers a seen tour per key', () => {
    expect(tourSeen('k1')).toBe(false);
    markTourSeen('k1');
    expect(tourSeen('k1')).toBe(true);
    expect(tourSeen('k2')).toBe(false);
  });

  it('finds a step by a CSS selector, and skips a selector that matches nothing', () => {
    render(
      <div>
        <table>
          <tbody>
            <tr>
              <td>แถวแรก</td>
            </tr>
          </tbody>
        </table>
        <GuideTour
          steps={[
            { selector: 'tbody tr:first-child', title: 'แถว', body: 'แถวบนสุด' },
            { selector: '.nothing', title: 'หาย', body: 'ไม่มีบนหน้า' },
          ]}
          open
          onClose={() => undefined}
          theme={THEME}
          labels={LABELS}
        />
      </div>,
    );
    expect(screen.getByText('ขั้น 1 จาก 1')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'แถว' })).toBeTruthy();
  });

  it('can put its close button in the corner and hide the back button on the first step', () => {
    const onClose = vi.fn();
    render(
      <div>
        <button data-tour="a">ก</button>
        <button data-tour="b">ข</button>
        <GuideTour
          steps={STEPS}
          open
          onClose={onClose}
          theme={{ ...THEME, corner: true }}
          labels={{ ...LABELS, skip: 'ปิดทัวร์' }}
        />
      </div>,
    );
    expect(screen.getByText('ย้อนกลับ').style.visibility).toBe('hidden');
    fireEvent.click(screen.getByRole('button', { name: 'ถัดไป' }));
    expect(screen.getByText('ย้อนกลับ').style.visibility).toBe('visible');
    fireEvent.click(screen.getByRole('button', { name: 'ปิดทัวร์' }));
    expect(onClose).toHaveBeenCalledWith(false);
  });
});
