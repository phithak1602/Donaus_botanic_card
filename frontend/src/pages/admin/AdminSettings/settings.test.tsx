import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/client';

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  const { resolveFixture } = await import('@/api/fixtures');
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        if (offline) throw new real.ApiError('OFFLINE', 0);
        const answer = await resolveFixture('GET', path);
        if (!staffView) return answer;
        if (path === '/admin/me') return { ...(answer as object), role: 'staff' };
        if (path === '/admin/settings') {
          const all = answer as { values: Record<string, unknown>; meta: { key: string }[] };
          return {
            values: Object.fromEntries(Object.entries(all.values).filter(([k]) => STAFF_KEYS.includes(k))),
            meta: all.meta.filter((m) => STAFF_KEYS.includes(m.key)),
          };
        }
        return answer;
      }),
      put: vi.fn(async (path: string, body: { changes: Record<string, unknown> }) => {
        puts.push(body.changes);
        if (refuse) throw refuse;
        return resolveFixture('PUT', path, body);
      }),
    },
  };
});

let staffView = false;
let offline = false;
let refuse: ApiError | null = null;
const puts: Record<string, unknown>[] = [];
const STAFF_KEYS = ['languages', 'legal_docs', 'receipt', 'rank_prizes', 'admin'];

const { resolveFixture } = await import('@/api/fixtures');
const { default: AdminSettings } = await import('./index');

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function open(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});
afterEach(() => {
  cleanup();
  staffView = false;
  offline = false;
  refuse = null;
  puts.length = 0;
});

function openPage(tab = '') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/admin/settings${tab && `?tab=${tab}`}`]}>
        <AdminSettings />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const PUBLISH = 'เผยแพร่การเปลี่ยนแปลง';
const box = (name: string) => screen.findByRole('textbox', { name });
const type = async (name: string, value: string) => {
  const input = await box(name);
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const publish = async () => {
  press(PUBLISH);
  fireEvent.click(await screen.findByRole('button', { name: 'เผยแพร่', hidden: true }));
};
const tabs = async () => (await screen.findAllByRole('tab')).map((t) => t.textContent);

describe('settings tabs', () => {
  it('shows staff four tabs and opens on the languages, without prices or opening hours', async () => {
    staffView = true;
    openPage();
    expect(await screen.findByRole('heading', { name: 'ภาษาที่เปิดให้ผู้เล่น' })).toBeTruthy();
    expect(await tabs()).toEqual(['ภาษา', 'เอกสารและใบเสร็จ', 'การเตือน', 'ประวัติการแก้']);
    expect(document.body.textContent).not.toMatch(/ราคาต่อคน|เวลาเปิดสวน/);
  });

  it('does not open the points tab for staff who type its address', async () => {
    staffView = true;
    openPage('points');
    expect(await screen.findByRole('heading', { name: 'ภาษาที่เปิดให้ผู้เล่น' })).toBeTruthy();
    expect(screen.queryByText('ใช้แต้มเป็นส่วนลด')).toBeNull();
  });

  it('shows the tester the points tab too', async () => {
    openPage('points');
    expect(await screen.findByRole('heading', { name: 'พลังการ์ด (ATK)' })).toBeTruthy();
    expect((await tabs()).at(-1)).toBe('แต้มและพลังการ์ด');
    expect(((await box('ผลเกม ระดับยาก ได้ GP')) as HTMLInputElement).value).toBe('ATK หาร 3');
    expect(((await box('ชนะการดวล ไม่เกิน')) as HTMLInputElement).value).toBe('30 ต่อวัน');
  });
});

describe('publishing', () => {
  it('waits for a change, shows old and new values, then sends only what changed', async () => {
    staffView = true;
    openPage('alerts');
    await box('เตือนว่าแน่นเมื่อมี');
    expect((screen.getByRole('button', { name: PUBLISH }) as HTMLButtonElement).disabled).toBe(true);
    await type('เตือนว่าแน่นเมื่อมี', '30');
    expect(screen.getByText('แก้แล้ว 1 ค่า')).toBeTruthy();
    press(PUBLISH);
    const dialog = await screen.findByRole('dialog', { hidden: true });
    expect(dialog.textContent).toContain('25 คน เป็น 30 คน');
    fireEvent.click(within(dialog).getByRole('button', { name: 'เผยแพร่', hidden: true }));
    expect(await screen.findByText('เผยแพร่แล้ว มีผลทันที')).toBeTruthy();
    expect(Object.keys(puts[0])).toEqual(['admin']);
    expect(puts[0].admin).toMatchObject({ busy_players: 30, gp_adjust_max: 5000 });
    expect(screen.getByText('ยังไม่มีการแก้ไข')).toBeTruthy();
    await type('เตือนว่าแน่นเมื่อมี', '25');
    await publish();
    await waitFor(() => expect(puts).toHaveLength(2));
  });

  it('keeps edits while switching tabs and forgets them on cancel', async () => {
    openPage('alerts');
    await type('เตือนว่าแน่นเมื่อมี', '99');
    fireEvent.click(screen.getByRole('tab', { name: 'ภาษา' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: '中文' }));
    expect(screen.getByText('แก้แล้ว 2 ค่า')).toBeTruthy();
    press('ยกเลิกที่แก้');
    expect(screen.getByText('ยังไม่มีการแก้ไข')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'การเตือน' }));
    expect(((await box('เตือนว่าแน่นเมื่อมี')) as HTMLInputElement).value).toBe('25');
  });

  it('says what is wrong under the field after leaving it, and does not publish', async () => {
    openPage('alerts');
    const input = await box('เตือนว่าแน่นเมื่อมี');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '' } });
    expect(screen.queryByText('ใส่จำนวนเต็มตั้งแต่ 1')).toBeNull();
    fireEvent.blur(input);
    expect(screen.getByText('ใส่จำนวนเต็มตั้งแต่ 1')).toBeTruthy();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    fireEvent.click(screen.getByRole('tab', { name: 'ภาษา' }));
    press(PUBLISH);
    expect(await screen.findByText('ยังเผยแพร่ไม่ได้ แก้ช่องที่มีข้อความสีแดงก่อน')).toBeTruthy();
    expect(await screen.findByText('ใส่จำนวนเต็มตั้งแต่ 1')).toBeTruthy();
    expect(puts).toHaveLength(0);
  });

  const colleague = async (change: Record<string, number>) => {
    const { values } = (await resolveFixture('GET', '/admin/settings')) as { values: { admin: object } };
    await resolveFixture('PUT', '/admin/settings', { changes: { admin: { ...values.admin, ...change } } });
  };

  it('does not undo what a colleague published meanwhile, and keeps what was typed', async () => {
    openPage('alerts');
    await type('เตือนว่าแน่นเมื่อมี', '31');
    await colleague({ camera_issue_min_plays: 7 });
    await publish();
    expect(await screen.findByText(/^มีคนแก้เรื่อง การเตือน ไปก่อนแล้ว/)).toBeTruthy();
    expect(puts).toEqual([]);
    expect(((await box('เตือนว่าแน่นเมื่อมี')) as HTMLInputElement).value).toBe('31');
    await publish();
    await waitFor(() => expect(screen.getByText(/^มีคนแก้เรื่อง การเตือน ไปก่อนแล้ว/)).toBeTruthy());
    expect(puts).toEqual([]);

    press('ยกเลิกที่แก้');
    await type('เตือนว่าแน่นเมื่อมี', '31');
    await publish();
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].admin).toMatchObject({ busy_players: 31, camera_issue_min_plays: 7 });
  });

  it('publishes when the colleague changed something else', async () => {
    openPage('alerts');
    await type('เตือนว่าแน่นเมื่อมี', '32');
    const { values } = (await resolveFixture('GET', '/admin/settings')) as { values: { receipt: object } };
    await resolveFixture('PUT', '/admin/settings', {
      changes: { receipt: { ...values.receipt, footer_note: 'ขอบคุณ' } },
    });
    await publish();
    expect(await screen.findByText('เผยแพร่แล้ว มีผลทันที')).toBeTruthy();
    expect(Object.keys(puts[0])).toEqual(['admin']);
  });

  it('keeps the edits when the latest values cannot be checked', async () => {
    openPage('alerts');
    await type('เตือนว่าแน่นเมื่อมี', '33');
    offline = true;
    await publish();
    expect(await screen.findByText(/อินเทอร์เน็ต|เชื่อมต่อ|เน็ต/)).toBeTruthy();
    expect(puts).toEqual([]);
    expect(((await box('เตือนว่าแน่นเมื่อมี')) as HTMLInputElement).value).toBe('33');
  });

  it('keeps the edits and says in plain Thai when the server refuses', async () => {
    refuse = new ApiError('SETTINGS_INVALID', 400, 'invalid value for admin', { key: 'admin', issues: [] });
    openPage('alerts');
    await type('เตือนว่าแน่นเมื่อมี', '30');
    await publish();
    const said = await screen.findByText(/ค่าในเรื่อง การเตือน ยังไม่ถูกต้อง/);
    expect(said.textContent).not.toContain('admin');
    expect(((await box('เตือนว่าแน่นเมื่อมี')) as HTMLInputElement).value).toBe('30');
  });
});

describe('documents', () => {
  it('calls a document that is not in use by plain words and never shows its made-up version', async () => {
    openPage('docs');
    const version = (await box('เวอร์ชัน')) as HTMLInputElement;
    expect([version.value, version.placeholder]).toEqual(['', 'ยังไม่ประกาศใช้']);
    expect(document.body.innerHTML).not.toContain('0.0-placeholder');
  });

  it('says a document is in use only once that is published', async () => {
    openPage('docs');
    fireEvent.click(await screen.findByRole('checkbox', { name: 'ใช้เอกสารนี้จริง ฝ่ายกฎหมายตรวจแล้ว' }));
    expect(screen.getByText('ตอนนี้ยังเป็นข้อความตัวอย่าง รอฝ่ายกฎหมาย')).toBeTruthy();
  });

  it('needs a version and a real text before a document is put to use', async () => {
    openPage('docs');
    fireEvent.click(await screen.findByRole('checkbox', { name: 'ใช้เอกสารนี้จริง ฝ่ายกฎหมายตรวจแล้ว' }));
    press(PUBLISH);
    expect(await screen.findByText('ใส่เวอร์ชัน เช่น 1.0')).toBeTruthy();
    expect(screen.getByText('ยังเป็นข้อความตัวอย่าง ใส่ข้อความจริงก่อน')).toBeTruthy();
  });

  it('edits each language of a document on its own', async () => {
    openPage('docs');
    await type('ชื่อเอกสาร', 'ข้อตกลงใหม่');
    fireEvent.click(screen.getByRole('combobox', { name: 'ภาษาที่แก้: ไทย' }));
    fireEvent.click(await screen.findByRole('option', { name: 'English' }));
    expect(((await box('ชื่อเอกสาร')) as HTMLInputElement).value).toBe('Terms of use');
    fireEvent.click(screen.getByRole('button', { name: 'ความเป็นส่วนตัว (PDPA)' }));
    expect(((await box('ชื่อเอกสาร')) as HTMLInputElement).value).toBe('Privacy notice (PDPA)');
    expect(screen.getByText('แก้แล้ว 1 ค่า')).toBeTruthy();
  });
});

describe('points', () => {
  it('estimates the discount a player gets back with the divisor of each level', async () => {
    openPage('points');
    await box('ผลเกม ระดับยาก ได้ GP');
    expect(document.body.textContent).toContain('ผู้เล่นทั่วไปได้ส่วนลดคืนราว 29 ถึง 100% ของค่าเล่น');
  });

  it('shows the least redeem that does not fit the step', async () => {
    openPage('points');
    await type('แลกขั้นต่ำ', '550');
    expect(screen.getByText('ต้องหารด้วย 100 ลงตัว')).toBeTruthy();
  });

  it('edits a number in the table by clicking it', async () => {
    openPage('points');
    const input = (await box('ตอบคำถามหลังการ์ดถูก ได้ GP')) as HTMLInputElement;
    fireEvent.focus(input);
    expect(input.value).toBe('20');
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 2]);
    fireEvent.change(input, { target: { value: '25' } });
    fireEvent.blur(input);
    expect(input.value).toBe('25');
    await publish();
    await waitFor(() => expect(puts[0]).toMatchObject({ gp_sources: { quiz: 25 } }));
  });

  it('shows the game GP divisor of each level with the replay rule, and edits it', async () => {
    openPage('points');
    expect(((await box('ผลเกม ระดับง่าย ได้ GP')) as HTMLInputElement).value).toBe('ATK หาร 8');
    expect(((await box('ผลเกม ระดับปานกลาง ได้ GP')) as HTMLInputElement).value).toBe('ATK หาร 8');
    expect(((await box('ผลเกม ระดับยาก ได้ GP')) as HTMLInputElement).value).toBe('ATK หาร 3');
    expect(screen.queryByRole('textbox', { name: 'ผลเกม ได้ GP' })).toBeNull();
    expect(screen.getAllByText('เล่นซ้ำได้ GP เต็ม วันละไม่เกิน 3 ครั้ง')).toHaveLength(3);
    expect(screen.queryByText('เพิ่มเฉพาะส่วนต่าง')).toBeNull();
    await type('ผลเกม ระดับยาก ได้ GP', '0');
    expect(screen.getByText('ผลเกม ระดับยาก ใส่ตัวเลขตั้งแต่ 1 ทศนิยมได้ 1 ตำแหน่ง')).toBeTruthy();
    await type('ผลเกม ระดับยาก ได้ GP', '1.7');
    expect(((await box('ผลเกม ระดับยาก ได้ GP')) as HTMLInputElement).value).toBe('ATK หาร 1.7');
    await publish();
    await waitFor(() => expect(puts[0]).toMatchObject({ gp_sources: { play_divisor_hard: 1.7 } }));
  });

  it('opens the card power table for editing on its button only', async () => {
    openPage('points');
    const cell = 'พลังการ์ด ระดับง่าย ขั้น 5';
    await screen.findByRole('button', { name: 'แก้ตารางพลังการ์ด' });
    expect(screen.queryByRole('textbox', { name: cell })).toBeNull();
    press('แก้ตารางพลังการ์ด');
    await type(cell, '10');
    expect(screen.getByText('ระดับง่าย พลังต้องไม่ลดลงเมื่อขั้นสูงขึ้น')).toBeTruthy();
  });
});

describe('history', () => {
  it('tells who changed what, from the old to the new value', async () => {
    openPage('history');
    const table = await screen.findByRole('table', { name: 'ประวัติการแก้' });
    expect(within(table).getByText('คนเดียว ผู้ใหญ่')).toBeTruthy();
    expect(within(table).getByText('100 บาท')).toBeTruthy();
    expect(within(table).getByText('120 บาท')).toBeTruthy();
    expect(within(table).getAllByText('สมหญิง ใจดี').length).toBeGreaterThan(0);
    expect(table.textContent).not.toContain('solo_adult');
    expect(screen.queryByRole('button', { name: PUBLISH })).toBeNull();
  });
});
