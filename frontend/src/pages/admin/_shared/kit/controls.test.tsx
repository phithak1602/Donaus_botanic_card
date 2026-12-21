import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import {
  ArrowButton,
  CheckBox,
  ColumnChart,
  DateRangePicker,
  Dialog,
  ManageMenu,
  NumberStrip,
  Pager,
  Panel,
  SearchField,
  Stars,
  TableWrap,
  Tabs,
  useDateRange,
  useTab,
} from './index';

beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const at = (rect: Partial<DOMRect>) => () =>
  ({ x: 0, y: 0, left: 0, top: 0, width: 44, height: 44, ...rect }) as DOMRect;

function Address() {
  const loc = useLocation();
  return <output data-testid="address">{loc.pathname + loc.search}</output>;
}
const address = () => screen.getByTestId('address').textContent;

describe('Panel', () => {
  it('names the section by its title or by its label', () => {
    render(
      <>
        <Panel title="แต่ละสถานี" note="คำอธิบาย">
          ก
        </Panel>
        <Panel label="รายชื่อ">ข</Panel>
      </>,
    );
    expect(screen.getByRole('region', { name: 'แต่ละสถานี' }).textContent).toContain('คำอธิบาย');
    expect(screen.getByRole('region', { name: 'รายชื่อ' })).toBeTruthy();
  });

  it('joins the tab above it without its rounded corner', () => {
    render(
      <Panel label="รายชื่อ" attached>
        ก
      </Panel>,
    );
    expect(screen.getByRole('region').style.borderTopLeftRadius).toBe('0px');
  });
});

describe('NumberStrip', () => {
  const items = [{ label: 'สมัครวันนี้', value: '9 คน', sub: 'เมื่อวาน 4 คน' }];

  it('shows the big number with its unit and the small ones', () => {
    render(<NumberStrip value="240" unit="คน" label="ผู้เล่นทั้งหมด" items={items} />);
    const strip = screen.getByRole('region', { name: 'ตัวเลขสำคัญ' });
    expect(within(strip).getByText('240').style.fontSize).toBe('60px');
    expect(strip.textContent).toContain('เมื่อวาน 4 คน');
  });

  it('keeps its size and hides the numbers while loading', () => {
    render(<NumberStrip value="240" unit="คน" label="ผู้เล่นทั้งหมด" items={items} loading />);
    expect(screen.queryByText('240')).toBeNull();
    expect(screen.queryByText('9 คน')).toBeNull();
    expect(screen.getByText('สมัครวันนี้')).toBeTruthy();
    expect(screen.getByRole('region').getAttribute('aria-busy')).toBe('true');
  });
});

describe('Tabs', () => {
  const KEYS = ['today', 'all'] as const;
  function Page() {
    const [tab, setTab] = useTab(KEYS, 'today');
    return (
      <>
        <Tabs
          label="ผู้เล่น"
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'today', label: 'เล่นวันนี้' },
            { key: 'all', label: 'ทั้งหมด', count: 240 },
          ]}
        />
        <Address />
      </>
    );
  }
  const open = (url: string) =>
    render(
      <MemoryRouter initialEntries={[url]}>
        <Page />
      </MemoryRouter>,
    );

  it('keeps the chosen tab in the address, so a refresh stays there', () => {
    open('/admin/pins?phone=081&page=3');
    fireEvent.click(screen.getByRole('tab', { name: /ทั้งหมด/ }));
    expect(address()).toBe('/admin/pins?phone=081&tab=all');
    expect(screen.getByRole('tab', { name: /ทั้งหมด/ }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: /เล่นวันนี้/ }));
    expect(address()).toBe('/admin/pins?phone=081');
  });

  it('opens the tab named in the address and ignores a name it does not know', () => {
    open('/x?tab=all');
    expect(screen.getByRole('tab', { selected: true }).textContent).toContain('ทั้งหมด');
    cleanup();
    open('/x?tab=nope');
    expect(screen.getByRole('tab', { selected: true }).textContent).toContain('เล่นวันนี้');
  });

  it('moves between tabs with the arrow keys and has one stop for the Tab key', () => {
    open('/x');
    const [first, second] = screen.getAllByRole('tab');
    expect([first.tabIndex, second.tabIndex]).toEqual([0, -1]);
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(second);
    expect(address()).toBe('/x?tab=all');
    fireEvent.keyDown(second, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(first);
  });

  it('is a list of links when the tabs lead to other pages', () => {
    render(
      <MemoryRouter>
        <Tabs
          label="ร้านค้าและของรางวัล"
          value="shops"
          tabs={[
            { key: 'rewards', label: 'ของรางวัล', to: '/admin/rewards' },
            { key: 'shops', label: 'ร้านค้า', to: '/admin/shops' },
          ]}
        />
      </MemoryRouter>,
    );
    const nav = screen.getByRole('navigation', { name: 'ร้านค้าและของรางวัล' });
    expect(within(nav).getByRole('link', { name: 'ร้านค้า' }).getAttribute('aria-current')).toBe('page');
    expect(within(nav).getByRole('link', { name: 'ของรางวัล' }).getAttribute('href')).toBe('/admin/rewards');
  });
});

describe('useDateRange', () => {
  function Page() {
    const { range, setRange, today } = useDateRange();
    return (
      <>
        <p data-testid="range">{`${range.from} ${range.to} ${today}`}</p>
        <button type="button" onClick={() => setRange({ from: '2026-12-01', to: '2026-12-10' })}>
          ตั้ง
        </button>
        <Address />
      </>
    );
  }
  const open = (url: string) => {
    vi.useFakeTimers({ now: new Date('2026-12-20T18:00:00Z') });
    render(
      <MemoryRouter initialEntries={[url]}>
        <Page />
      </MemoryRouter>,
    );
  };

  it('starts with the last seven Bangkok days and writes a choice to the address', () => {
    open('/admin/stats?tab=a&page=2');
    expect(screen.getByTestId('range').textContent).toBe('2026-12-15 2026-12-21 2026-12-21');
    fireEvent.click(screen.getByRole('button'));
    expect(address()).toBe('/admin/stats?tab=a&from=2026-12-01&to=2026-12-10');
    expect(screen.getByTestId('range').textContent).toContain('2026-12-01 2026-12-10');
  });

  it('falls back to the last seven days when the address is wrong', () => {
    open('/admin/stats?from=2026-12-10&to=2026-12-01');
    expect(screen.getByTestId('range').textContent).toContain('2026-12-15 2026-12-21');
  });
});

describe('DateRangePicker', () => {
  const props = { value: { from: '2026-12-15', to: '2026-12-21' }, today: '2026-12-21' };
  const start = (extra: { seasonStart?: string; marked?: Set<string> } = {}) => {
    const onChange = vi.fn();
    render(<DateRangePicker {...props} onChange={onChange} {...extra} />);
    const opener = screen.getByRole('button', { name: /เลือกช่วงวันที่/ });
    act(() => opener.focus());
    fireEvent.click(opener);
    return { onChange, opener };
  };

  it('shows the range on its button and changes nothing until the person confirms', () => {
    const { onChange, opener } = start();
    expect(opener.textContent).toBe('15 ธ.ค. ถึง 21 ธ.ค. 2569');
    fireEvent.click(screen.getByRole('button', { name: /^1 ธ.ค. 2569/ }));
    fireEvent.click(screen.getByRole('button', { name: /^10 ธ.ค. 2569/ }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'ดูช่วงนี้' }));
    expect(onChange).toHaveBeenCalledWith({ from: '2026-12-01', to: '2026-12-10' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('accepts the last day before the first one', () => {
    const { onChange } = start();
    fireEvent.click(screen.getByRole('button', { name: /^10 ธ.ค. 2569/ }));
    fireEvent.click(screen.getByRole('button', { name: /^3 ธ.ค. 2569/ }));
    fireEvent.click(screen.getByRole('button', { name: 'ดูช่วงนี้' }));
    expect(onChange).toHaveBeenCalledWith({ from: '2026-12-03', to: '2026-12-10' });
  });

  it('fills the days from a preset and offers the season only when its start is known', () => {
    const { onChange } = start();
    expect(screen.queryByRole('button', { name: 'ตลอดฤดูกาล' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'เดือนที่แล้ว' }));
    expect((screen.getByLabelText('ตั้งแต่') as HTMLInputElement).value).toBe('1 พ.ย. 2569');
    fireEvent.click(screen.getByRole('button', { name: 'ดูช่วงนี้' }));
    expect(onChange).toHaveBeenCalledWith({ from: '2026-11-01', to: '2026-11-30' });
    cleanup();
    start({ seasonStart: '2026-10-01' });
    expect(screen.getByRole('button', { name: 'ตลอดฤดูกาล' })).toBeTruthy();
  });

  it('blocks days after today and marks the days people played in words too', () => {
    start({ marked: new Set(['2026-12-16']) });
    expect((screen.getByRole('button', { name: /^22 ธ.ค. 2569/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'เดือนถัดไป' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('button', { name: '16 ธ.ค. 2569 มีคนเล่น' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'เดือนก่อนหน้า' }));
    expect(screen.getByText('พฤศจิกายน 2569')).toBeTruthy();
  });

  it('keeps a wrongly typed day in its box, says how to write it and does not close', () => {
    const { onChange } = start();
    const from = screen.getByLabelText('ตั้งแต่') as HTMLInputElement;
    fireEvent.change(from, { target: { value: '31/2/2569' } });
    fireEvent.blur(from);
    expect(from.value).toBe('31/2/2569');
    expect(screen.getByRole('alert').textContent).toContain('21/12/2569');
    fireEvent.click(screen.getByRole('button', { name: 'ดูช่วงนี้' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('closes with Escape or a press outside, without a change, and gives the focus back', () => {
    const { onChange, opener } = start();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
    fireEvent.click(opener);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('Pager', () => {
  const show = (page: number, onPage = vi.fn()) => {
    render(<Pager page={page} pages={20} onPage={onPage} total={240} perPage={12} unit="คน" />);
    return onPage;
  };

  it('says which rows are on screen and marks the current page', () => {
    show(2);
    expect(screen.getByText('แสดง 13 ถึง 24 จาก 240 คน')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'หน้า 2' }).getAttribute('aria-current')).toBe('page');
  });

  it('goes to the first, previous, next, last and any numbered page', () => {
    const onPage = show(5);
    for (const name of ['หน้าแรก', 'หน้าก่อน', 'หน้า 6', 'หน้าถัดไป', 'หน้าสุดท้าย'])
      fireEvent.click(screen.getByRole('button', { name }));
    expect(onPage.mock.calls.map((c) => c[0])).toEqual([1, 4, 6, 6, 20]);
  });

  it('jumps to a typed page and keeps it inside the list', () => {
    const onPage = show(1);
    const box = screen.getByLabelText('ไปหน้า') as HTMLInputElement;
    fireEvent.change(box, { target: { value: '9x9' } });
    expect(box.value).toBe('99');
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onPage).toHaveBeenCalledExactlyOnceWith(20);
  });

  it('switches the arrows off at the ends', () => {
    show(1);
    expect((screen.getByRole('button', { name: 'หน้าแรก' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'หน้าถัดไป' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('ManageMenu', () => {
  const setup = (rect: Partial<DOMRect> = { top: 100, left: 900 }) => {
    const pin = vi.fn();
    const remove = vi.fn();
    render(
      <MemoryRouter>
        <TableWrap label="ผู้เล่น">
          <tbody>
            <tr>
              <td>
                <ManageMenu
                  label="จัดการ ใบเตย"
                  items={[
                    { label: 'ออกรหัสชั่วคราว', icon: 'key', onSelect: pin },
                    { label: 'ดูการเล่น', icon: 'chart', to: '/admin/stats' },
                    { label: 'ลบผู้เล่น', icon: 'trash', onSelect: remove, danger: true },
                  ]}
                />
              </td>
            </tr>
          </tbody>
        </TableWrap>
        <Address />
      </MemoryRouter>,
    );
    const opener = screen.getByRole('button', { name: 'จัดการ ใบเตย' });
    opener.getBoundingClientRect = at(rect);
    act(() => opener.focus());
    return { opener, pin, remove };
  };

  it('is drawn outside the scrolling table, so the table cannot clip it', () => {
    const { opener } = setup();
    expect(opener.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(opener);
    const menu = screen.getByRole('menu', { name: 'จัดการ ใบเตย' });
    expect(menu.closest('.admin-table')).toBeNull();
    expect(menu.style.position).toBe('fixed');
    expect(opener.getAttribute('aria-expanded')).toBe('true');
  });

  it('opens upwards near the bottom of the window', () => {
    const { opener } = setup({ top: 720, left: 900 });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(148);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(208);
    fireEvent.click(opener);
    expect(parseFloat(screen.getByRole('menu').style.top)).toBe(720 - 4 - 148);
  });

  it('stays beside its button when the page is shown smaller', () => {
    const { opener } = setup({ top: 450, left: 900 });
    const root = document.documentElement;
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(148);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this === root ? 1600 : 208;
    });
    vi.spyOn(root, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1440, 0));
    const shown = opener.getBoundingClientRect();
    fireEvent.click(opener);
    expect(parseFloat(screen.getByRole('menu').style.top)).toBeCloseTo((shown.top + shown.height) / 0.9 + 4, 3);
  });

  it('moves with the arrow keys, Home and End, and runs the chosen item', () => {
    const { opener, pin, remove } = setup();
    fireEvent.click(opener);
    const items = screen.getAllByRole('menuitem');
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1], { key: 'End' });
    expect(document.activeElement).toBe(items[2]);
    fireEvent.keyDown(items[2], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.click(items[0]);
    expect(pin).toHaveBeenCalledOnce();
    expect(remove).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('closes with Escape and gives the focus back to its button', () => {
    const { opener } = setup();
    fireEvent.click(opener);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('closes on a press outside and when the page scrolls', () => {
    const { opener } = setup();
    fireEvent.click(opener);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(opener);
    fireEvent.scroll(screen.getByRole('group', { name: 'ผู้เล่น' }));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('follows a link item', () => {
    const { opener } = setup();
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole('menuitem', { name: 'ดูการเล่น' }));
    expect(address()).toBe('/admin/stats');
    expect(screen.queryByRole('menu')).toBeNull();
  });
});

describe('ColumnChart', () => {
  const items = [
    { key: 'a', label: '19 ธ.ค.', value: 4 },
    { key: 'b', label: '20 ธ.ค.', value: 0 },
    { key: 'c', label: '21 ธ.ค.', value: 9 },
  ];

  it('gives screen readers the numbers as a table', () => {
    render(<ColumnChart label="ผู้เล่นแต่ละวัน" items={items} format={(n) => `${n} คน`} />);
    const table = screen.getByRole('table', { name: 'ผู้เล่นแต่ละวัน' });
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(table.textContent).toContain('9 คน');
    expect(screen.getByRole('table', { name: 'ผู้เล่นแต่ละวัน' }).parentElement?.className).toBe('sr-only');
  });

  it('tells the value of a column on focus and with the arrow keys', () => {
    render(<ColumnChart label="ผู้เล่นแต่ละวัน" items={items} />);
    const chart = screen.getByRole('group', { name: /ผู้เล่นแต่ละวัน/ });
    act(() => chart.focus());
    expect(screen.getByRole('status').textContent).toBe('21 ธ.ค. 9');
    fireEvent.keyDown(chart, { key: 'Home' });
    expect(screen.getByRole('status').textContent).toBe('19 ธ.ค. 4');
    act(() => chart.blur());
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('paints the highest column dark, or the ones marked as today', () => {
    const { container, rerender } = render(<ColumnChart label="ก" items={items} />);
    const hot = () => [...container.querySelectorAll('[data-hot]')].map((e) => e.getAttribute('data-hot'));
    expect(hot()).toEqual(['c']);
    rerender(<ColumnChart label="ก" items={items.map((x) => ({ ...x, hot: x.key === 'a' }))} />);
    expect(hot()).toEqual(['a']);
  });

  it('marks no column as the highest when every value is zero', () => {
    const { container } = render(<ColumnChart label="ก" items={items.map((x) => ({ ...x, value: 0 }))} />);
    expect(container.querySelectorAll('[data-hot]')).toHaveLength(0);
  });
});

describe('small controls', () => {
  it('gives a mixed check box its own state', () => {
    const onChange = vi.fn();
    render(<CheckBox checked={false} some label="เลือกทุกคนในหน้านี้" onChange={onChange} />);
    const box = screen.getByRole('checkbox', { name: 'เลือกทุกคนในหน้านี้' }) as HTMLInputElement;
    expect(box.indeterminate).toBe(true);
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('reads the stars as one sentence', () => {
    render(<Stars value={4} />);
    expect(screen.getByRole('img', { name: '4 จาก 5 ดาว' })).toBeTruthy();
  });

  it('labels the search box and clears it with one press', () => {
    const onChange = vi.fn();
    render(<SearchField label="ค้นหาผู้เล่น" placeholder="เบอร์โทร หรือชื่อเล่น" value="ใบ" onChange={onChange} />);
    expect(screen.getByRole('searchbox', { name: 'ค้นหาผู้เล่น' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ล้างคำค้น' }));
    expect(onChange).toHaveBeenCalledWith('');
  });

  it('draws the way-out button as a link when it leads to a page', () => {
    render(
      <MemoryRouter>
        <ArrowButton to="/admin/review">ตรวจคะแนน</ArrowButton>
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'ตรวจคะแนน' }).getAttribute('href')).toBe('/admin/review');
  });
});

describe('Dialog', () => {
  it('has a line under its title and a close button', () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="ออกรหัสชั่วคราว" sub="ใบเตย 08x-xxx-0001" width={560}>
        ก
      </Dialog>,
    );
    const d = screen.getByRole('dialog', { name: 'ออกรหัสชั่วคราว' });
    expect(d.textContent).toContain('ใบเตย 08x-xxx-0001');
    expect(d.style.width).toContain('560px');
    fireEvent.click(screen.getByRole('button', { name: 'ปิด' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('cannot be closed while it is saving', () => {
    render(
      <Dialog open busy onClose={vi.fn()} title="ลบผู้เล่น">
        ก
      </Dialog>,
    );
    expect((screen.getByRole('button', { name: 'ปิด' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
