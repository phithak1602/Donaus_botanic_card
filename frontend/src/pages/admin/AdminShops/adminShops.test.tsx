import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminRewardRow } from '@bcq/shared';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
interface Call {
  method: Method;
  path: string;
  body?: unknown;
}

const calls: Call[] = [];
let refuse: ((call: Call) => Error | null) | null = null;
let answer: ((call: Call) => unknown) | null = null;

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  const { resolveFixture } = await import('@/api/fixtures');
  const run = (method: Method) => async (path: string, body?: unknown) => {
    const call = { method, path, body: body instanceof FormData ? [...body.keys()] : body };
    if (method !== 'GET') calls.push(call);
    const problem = refuse?.(call);
    if (problem) throw problem;
    return answer?.(call) ?? resolveFixture(method, path, body);
  };
  return {
    ...real,
    api: {
      ...real.api,
      get: run('GET'),
      post: run('POST'),
      put: run('PUT'),
      patch: run('PATCH'),
      del: run('DELETE'),
      upload: run('POST'),
    },
  };
});

const { ApiError, api } = await import('@/api/client');
const { default: AdminShops } = await import('./index');

const sizes = new Map<string, [number, number]>();
class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  naturalWidth = 0;
  naturalHeight = 0;
  set src(url: string) {
    const size = sizes.get(url);
    if (size) [this.naturalWidth, this.naturalHeight] = size;
    setTimeout(() => (size ? this.onload?.() : this.onerror?.()));
  }
}

function picture(width: number, height: number, bytes = 1000, type = 'image/png') {
  const file = new File(['x'], 'a.png', { type });
  Object.defineProperty(file, 'size', { value: bytes });
  sizes.set(`blob:${sizes.size}`, [width, height]);
  return file;
}

function open(url = '/admin/shops') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[url]}>
        <AdminShops />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const manage = async (name: string, item: string) => {
  fireEvent.click(await screen.findByRole('button', { name: `จัดการ ${name}` }));
  fireEvent.click(await screen.findByRole('menuitem', { name: item }));
  return screen.findByRole('dialog');
};
const type = (box: HTMLElement, label: string, value: string) =>
  fireEvent.change(within(box).getByLabelText(label), { target: { value } });
const press = (box: HTMLElement, name: string) => fireEvent.click(within(box).getByRole('button', { name }));
const pick = (box: HTMLElement, file: File) =>
  fireEvent.change(box.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } });
const addReward = async (body: Partial<AdminRewardRow>) =>
  api.post<AdminRewardRow>('/admin/rewards', { cost_gp: 100, ...body });
const writes = () => calls.map((c) => [c.method, c.path, c.body]);

beforeEach(() => {
  calls.length = 0;
  refuse = null;
  answer = null;
  sizes.clear();
  let n = 0;
  vi.stubGlobal('Image', FakeImage);
  URL.createObjectURL = () => `blob:${n++}`;
  URL.revokeObjectURL = () => undefined;
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('numbers of the chosen dates', () => {
  it('shows the discount and the redeemed rewards of the range in the address', async () => {
    open('/admin/shops?from=2026-12-15&to=2026-12-21');
    expect(await screen.findByText('รวม 980.00 บาท จาก 25 ครั้ง')).toBeTruthy();
    expect(screen.getByText('รวม 25 ชิ้น เรียงจากมากไปน้อย')).toBeTruthy();
    expect(screen.getByText('9 ชิ้น')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^เลือกช่วงวันที่/ })).toBeTruthy();
  });

  it('says so when nothing was redeemed', async () => {
    answer = ({ path }) =>
      path.startsWith('/admin/shops/stats')
        ? {
            from: '2026-12-21',
            to: '2026-12-21',
            discount: { total_baht: 0, count: 0, days: [{ date: '2026-12-21', baht: 0, count: 0 }] },
            shops: [],
            rewards: { total: 0, items: [] },
          }
        : undefined;
    open('/admin/shops?from=2026-12-21&to=2026-12-21');
    expect(await screen.findByText('รวม 0.00 บาท จาก 0 ครั้ง')).toBeTruthy();
    expect(screen.getByText('ช่วงวันที่นี้ยังไม่มีใครแลกของรางวัล')).toBeTruthy();
  });

  it('offers the whole season as a range', async () => {
    open();
    await screen.findByText(/^รวม .* บาท จาก/);
    fireEvent.click(screen.getByRole('button', { name: /เลือกช่วงวันที่/ }));
    expect(await screen.findByRole('button', { name: 'ตลอดฤดูกาล' })).toBeTruthy();
  });

  it('offers to load again when the numbers fail, without losing the lists', async () => {
    refuse = ({ path }) => (path.startsWith('/admin/shops/stats') ? new ApiError('OFFLINE', 0) : null);
    open();
    expect(await screen.findByRole('button', { name: 'ลองโหลดอีกครั้ง' })).toBeTruthy();
    expect(await screen.findByRole('switch', { name: /^เปิดให้แลก เครื่องดื่ม/ })).toBeTruthy();
  });
});

describe('rewards tab', () => {
  it('closes a reward with one press, and puts it back when saving fails', async () => {
    await addReward({ name_th: 'สมุดจด' });
    calls.length = 0;
    open();
    const sw = () => screen.getByRole('switch', { name: 'เปิดให้แลก สมุดจด' });
    fireEvent.click(await screen.findByRole('switch', { name: 'เปิดให้แลก สมุดจด' }));
    expect(await screen.findByText('ปิดแลก สมุดจด แล้ว')).toBeTruthy();
    expect(sw().getAttribute('aria-checked')).toBe('false');
    expect(calls[0]).toMatchObject({ method: 'PATCH', body: { active: false } });

    refuse = ({ method }) => (method === 'PATCH' ? new ApiError('REWARD_NOT_FOUND', 404) : null);
    fireEvent.click(sw());
    expect((await screen.findByRole('alert')).textContent).toContain('สมุดจด: ไม่พบของรางวัลนี้');
    expect(sw().getAttribute('aria-checked')).toBe('false');
  });

  it('switches the bill discount at shops off and on like a reward, and puts it back when saving fails', async () => {
    open();
    const name = 'เปิดให้แลก ส่วนลดค่าบิลที่ร้านค้า';
    const sw = () => screen.getByRole('switch', { name });
    expect((await screen.findByRole('switch', { name })).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(sw());
    expect(await screen.findByText('ปิดแลก ส่วนลดค่าบิลที่ร้านค้า แล้ว')).toBeTruthy();
    expect(sw().getAttribute('aria-checked')).toBe('false');
    expect(writes()).toEqual([['PUT', '/admin/bill-discount', { enabled: false }]]);

    refuse = ({ method }) => (method === 'PUT' ? new ApiError('OFFLINE', 0) : null);
    fireEvent.click(sw());
    expect((await screen.findByRole('alert')).textContent).toContain('ส่วนลดค่าบิลที่ร้านค้า:');
    expect(sw().getAttribute('aria-checked')).toBe('false');

    refuse = null;
    fireEvent.click(sw());
    expect(await screen.findByText('เปิดแลก ส่วนลดค่าบิลที่ร้านค้า แล้ว')).toBeTruthy();
    expect(sw().getAttribute('aria-checked')).toBe('true');
  });

  describe('the tree row', () => {
    beforeEach(async () => {
      await api.put('/admin/tree', {
        enabled: true,
        pickup: { th: 'ศาลาข้างโรงเรือน 2', en: 'Pavilion by Greenhouse 2', zh: '2 号温室旁凉亭' },
      });
      calls.length = 0;
    });

    const treeRow = async () => (await screen.findByText('ต้นไม้', { selector: 'td' })).closest('tr') as HTMLElement;

    it('shows today numbers from the server', async () => {
      open();
      const row = await treeRow();
      await within(row).findByText('ราคาวันนี้ 9,000 GP');
      expect(within(row).getByText('วันนี้แจก 3 จาก 20 ต้น').closest('.shops-facts')).toBeNull();
      expect(within(row).getByText('รวม 3 จาก 100 ต้น').closest('.shops-facts')).toBeNull();
      expect(within(row).getByText('วันนี้แจก 3 จาก 20 ต้น')).toBeTruthy();
      expect(within(row).getByText('เหลือ 17 ต้น')).toBeTruthy();
      expect(within(row).getByText('รวม 3 จาก 100 ต้น')).toBeTruthy();
    });

    it('says why there are no numbers before the start day', async () => {
      answer = ({ method, path }) =>
        method === 'GET' && path === '/admin/tree'
          ? {
              enabled: false,
              open_claim: true,
              start_date: null,
              today: null,
              given_total: 0,
              total: 100,
              pickup: { th: '', en: '', zh: '' },
            }
          : undefined;
      open();
      expect(await screen.findByText('ยังไม่ได้กำหนดวันเริ่มแจก')).toBeTruthy();
    });

    it('says the giveaway has not started when a start day is set', async () => {
      answer = ({ method, path }) =>
        method === 'GET' && path === '/admin/tree'
          ? {
              enabled: true,
              open_claim: true,
              start_date: '2027-01-10',
              today: null,
              given_total: 0,
              total: 100,
              pickup: { th: 'x', en: '', zh: '' },
            }
          : undefined;
      open();
      expect(await screen.findByText('ยังไม่ถึงวันเริ่มแจก')).toBeTruthy();
    });

    it('switches off and on, puts it back when saving fails, and keeps the switch the same size', async () => {
      open();
      const name = 'เปิดให้แลก ต้นไม้';
      const sw = () => screen.getByRole('switch', { name });
      await waitFor(() => expect(sw()).toHaveProperty('disabled', false));
      expect(sw().getAttribute('aria-checked')).toBe('true');
      const box = () => [sw().style.width, sw().style.height, sw().style.padding, sw().style.border, sw().className];
      const before = box();
      fireEvent.click(sw());
      expect(await screen.findByText('ปิดแลก ต้นไม้ แล้ว')).toBeTruthy();
      expect(sw().getAttribute('aria-checked')).toBe('false');
      expect(box()).toEqual(before);
      expect(writes()).toEqual([
        [
          'PUT',
          '/admin/tree',
          { enabled: false, pickup: { th: 'ศาลาข้างโรงเรือน 2', en: 'Pavilion by Greenhouse 2', zh: '2 号温室旁凉亭' } },
        ],
      ]);

      refuse = ({ method }) => (method === 'PUT' ? new ApiError('OFFLINE', 0) : null);
      fireEvent.click(sw());
      expect((await screen.findByRole('alert')).textContent).toContain('ต้นไม้:');
      expect(sw().getAttribute('aria-checked')).toBe('false');

      refuse = null;
      fireEvent.click(sw());
      expect(await screen.findByText('เปิดแลก ต้นไม้ แล้ว')).toBeTruthy();
      expect(sw().getAttribute('aria-checked')).toBe('true');
    });

    it('asks for the Thai pickup place when the switch is turned on without one, and puts the switch back', async () => {
      await api.put('/admin/tree', { enabled: false, pickup: { th: '', en: '', zh: '' } });
      calls.length = 0;
      open();
      const sw = () => screen.getByRole('switch', { name: 'เปิดให้แลก ต้นไม้' });
      await waitFor(() => expect(sw()).toHaveProperty('disabled', false));
      expect(sw().getAttribute('aria-checked')).toBe('false');
      fireEvent.click(sw());
      expect((await screen.findByRole('alert')).textContent).toContain('ใส่จุดรับต้นไม้ภาษาไทยก่อนเปิดให้แลก');
      await waitFor(() => expect(sw().getAttribute('aria-checked')).toBe('false'));
      expect(writes()).toEqual([['PUT', '/admin/tree', { enabled: true, pickup: { th: '', en: '', zh: '' } }]]);
    });

    it('edits the pickup place in three languages and saves it', async () => {
      open();
      fireEvent.click(await screen.findByRole('button', { name: 'แก้จุดรับต้นไม้' }));
      const box = await screen.findByRole('dialog');
      expect(within(box).getByLabelText('ไทย')).toHaveProperty('value', 'ศาลาข้างโรงเรือน 2');
      expect(within(box).getByLabelText('ไทย').getAttribute('maxlength')).toBe('120');
      expect(within(box).getByLabelText('English').getAttribute('maxlength')).toBe('120');
      expect(within(box).getByLabelText('中文').getAttribute('maxlength')).toBe('120');
      type(box, 'ไทย', 'ศาลาริมน้ำ');
      press(box, 'บันทึกจุดรับต้นไม้');
      expect(await screen.findByText('บันทึกจุดรับต้นไม้แล้ว')).toBeTruthy();
      expect(writes()).toEqual([
        [
          'PUT',
          '/admin/tree',
          { enabled: true, pickup: { th: 'ศาลาริมน้ำ', en: 'Pavilion by Greenhouse 2', zh: '2 号温室旁凉亭' } },
        ],
      ]);
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('keeps what was typed when the server refuses the pickup place', async () => {
      open();
      fireEvent.click(await screen.findByRole('button', { name: 'แก้จุดรับต้นไม้' }));
      const box = await screen.findByRole('dialog');
      refuse = ({ method }) => (method === 'PUT' ? new ApiError('VALIDATION', 400) : null);
      type(box, 'ไทย', '');
      press(box, 'บันทึกจุดรับต้นไม้');
      await waitFor(() => expect(within(box).getByRole('alert')).toBeTruthy());
      expect(within(box).getByLabelText('English')).toHaveProperty('value', 'Pavilion by Greenhouse 2');
      expect(within(box).getByRole('button', { name: 'บันทึกจุดรับต้นไม้' })).toHaveProperty('disabled', false);
    });
  });

  it('does not offer the tree as a kind of reward to create', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'เพิ่มของรางวัล' }));
    const box = await screen.findByRole('dialog');
    fireEvent.click(within(box).getByRole('combobox', { name: /^ประเภท/ }));
    const options = (await screen.findAllByRole('option')).map((o) => o.textContent);
    expect(options).toContain('วอลเปเปอร์');
    expect(options).not.toContain('ต้นไม้');
  });

  it('a wallpaper without a file cannot be switched on and says why', async () => {
    await addReward({ name_th: 'วอลเปเปอร์ว่าง', kind: 'wallpaper' });
    open();
    const sw = await screen.findByRole('switch', { name: 'เปิดให้แลก วอลเปเปอร์ว่าง' });
    expect(sw).toHaveProperty('disabled', true);
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(within(sw.closest('tr') as HTMLElement).getByText('ยังไม่มีไฟล์ ผู้เล่นยังไม่เห็น')).toBeTruthy();
  });

  it('keeps the price and stock under the name, for narrow screens without those columns', async () => {
    open();
    const nameOf = async (label: string) =>
      (await screen.findByRole('switch', { name: `เปิดให้แลก ${label}` })).closest('tr')?.querySelector('td')
        ?.textContent;
    expect(await nameOf('ส่วนลด 10% ร้านของที่ระลึก/ร้านต้นไม้')).toContain('800 GP เหลือ 200 ชิ้น');
    expect(await nameOf('สิทธิ์ลุ้นรางวัลใหญ่ประจำงาน')).toContain('3,200 GP ไม่จำกัดจำนวน');
  });

  it('deleting names the reward and how many were redeemed, then the row is gone', async () => {
    open();
    const box = await manage('ส่วนลด 10% ร้านของที่ระลึก/ร้านต้นไม้', 'ลบ');
    expect(within(box).getByText('ส่วนลด 10% ร้านของที่ระลึก/ร้านต้นไม้')).toBeTruthy();
    expect(within(box).getByText(/คนที่แลกไปแล้ว 14 ชิ้นไม่เสียสิทธิ์/)).toBeTruthy();
    expect(calls).toEqual([]);
    press(box, 'ลบของรางวัล');
    await waitFor(() => expect(screen.queryByRole('switch', { name: /^เปิดให้แลก ส่วนลด 10%/ })).toBeNull());
    expect(writes()).toEqual([['DELETE', '/admin/rewards/2', undefined]]);
  });

  it('saves only what changed; an empty stock means no limit', async () => {
    const { id } = await addReward({ name_th: 'แก้วน้ำ', stock: 5, kind: 'gift' });
    calls.length = 0;
    open();
    const box = await manage('แก้วน้ำ', 'แก้ไข');
    type(box, 'จำนวนคงเหลือ', '');
    type(box, 'ใช้กี่ GP', '250');
    press(box, 'บันทึกของรางวัล');
    expect(await screen.findByText('บันทึก แก้วน้ำ แล้ว')).toBeTruthy();
    expect(writes()).toEqual([['PATCH', `/admin/rewards/${id}`, { cost_gp: 250, stock: null }]]);
  });

  it('keeps what was typed and says what is wrong', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'เพิ่มของรางวัล' }));
    const box = await screen.findByRole('dialog');
    type(box, 'ใช้กี่ GP', '0');
    press(box, 'บันทึกของรางวัล');
    expect(within(box).getByText('กรอกชื่อของรางวัล')).toBeTruthy();
    expect(within(box).getByText('ใส่จำนวนเต็มตั้งแต่ 1')).toBeTruthy();
    expect(within(box).getByLabelText('ใช้กี่ GP')).toHaveProperty('value', '0');
    expect(calls).toEqual([]);
  });

  it('names in English and Chinese are edited in the same place', async () => {
    const { id } = await addReward({ name_th: 'ร่ม', name_en: 'Umbrella' });
    calls.length = 0;
    open();
    const box = await manage('ร่ม', 'แก้ไข');
    press(box, 'English');
    expect(within(box).getByLabelText('ชื่อของรางวัล')).toHaveProperty('value', 'Umbrella');
    press(box, '中文');
    type(box, 'ชื่อของรางวัล', '雨伞');
    press(box, 'บันทึกของรางวัล');
    await waitFor(() => expect(writes()).toEqual([['PATCH', `/admin/rewards/${id}`, { name_zh: '雨伞' }]]));
  });
});

describe('the picture of a reward', () => {
  const remove = (box: HTMLElement) => within(box).queryByRole('button', { name: 'ลบรูป' });

  it('is removed on saving, and pressing cancel keeps it', async () => {
    const { id } = await addReward({ name_th: 'กระเป๋าผ้า' });
    await api.upload(`/admin/rewards/${id}/image`, new FormData());
    calls.length = 0;
    open();
    let box = await manage('กระเป๋าผ้า', 'แก้ไข');
    press(box, 'ลบรูป');
    expect(within(box).getByText('ยังไม่มีรูป')).toBeTruthy();
    expect(within(box).getByText('กดบันทึกเพื่อลบรูปนี้')).toBeTruthy();
    expect(remove(box)).toBeNull();
    press(box, 'ยกเลิก');
    expect(calls).toEqual([]);

    box = await manage('กระเป๋าผ้า', 'แก้ไข');
    press(box, 'ลบรูป');
    press(box, 'บันทึกของรางวัล');
    expect(await screen.findByText('บันทึก กระเป๋าผ้า แล้ว')).toBeTruthy();
    expect(writes()).toEqual([['DELETE', `/admin/rewards/${id}/image`, undefined]]);
  });

  it('can be replaced after pressing remove, without a removal in between', async () => {
    const { id } = await addReward({ name_th: 'พวงกุญแจ' });
    await api.upload(`/admin/rewards/${id}/image`, new FormData());
    calls.length = 0;
    open();
    const box = await manage('พวงกุญแจ', 'แก้ไข');
    press(box, 'ลบรูป');
    pick(box, picture(400, 400));
    expect(await within(box).findByText('เลือกแล้ว กดบันทึกเพื่อใช้รูปนี้')).toBeTruthy();
    press(box, 'บันทึกของรางวัล');
    await waitFor(() => expect(writes()).toEqual([['POST', `/admin/rewards/${id}/image`, ['image']]]));
  });

  it('has nothing to remove without a picture, and the file of a wallpaper stays', async () => {
    await addReward({ name_th: 'หมวก' });
    open();
    const box = await manage('หมวก', 'แก้ไข');
    expect(remove(box)).toBeNull();
    press(box, 'ยกเลิก');
    expect(remove(await manage('วอลเปเปอร์/สติกเกอร์การ์ด (ดิจิทัล)', 'แก้ไข'))).toBeNull();
  });
});

describe('the wallpaper file', () => {
  const chooseWallpaper = async (box: HTMLElement) => {
    fireEvent.click(within(box).getByRole('combobox', { name: /^ประเภท/ }));
    fireEvent.click(await within(box).findByRole('option', { name: 'วอลเปเปอร์' }));
  };

  it('must be a portrait PNG or JPG of at most 5 MB', async () => {
    open();
    const box = await manage('วอลเปเปอร์/สติกเกอร์การ์ด (ดิจิทัล)', 'แก้ไข');
    expect(within(box).getByText('PNG หรือ JPG แนวตั้ง ไม่เกิน 5 MB')).toBeTruthy();
    pick(box, picture(900, 400));
    expect(await within(box).findByText('รูปนี้เป็นแนวนอน ต้องใช้รูปแนวตั้ง')).toBeTruthy();
    pick(box, picture(400, 900, 6 * 1024 * 1024));
    expect(await within(box).findByText('ไฟล์ใหญ่เกิน 5 MB ย่อรูปแล้วเลือกใหม่')).toBeTruthy();
    pick(box, picture(400, 900, 1000, 'image/webp'));
    expect(await within(box).findByText('ใช้ได้เฉพาะไฟล์ PNG หรือ JPG')).toBeTruthy();
    sizes.clear();
    pick(box, new File(['x'], 'broken.png', { type: 'image/png' }));
    expect(await within(box).findByText('เปิดไฟล์นี้ไม่ได้ ลองเลือกไฟล์อื่น')).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it('replaces the file of an existing wallpaper', async () => {
    open();
    const box = await manage('วอลเปเปอร์/สติกเกอร์การ์ด (ดิจิทัล)', 'แก้ไข');
    pick(box, picture(400, 900));
    expect(await within(box).findByText('เลือกแล้ว กดบันทึกเพื่อใช้รูปนี้')).toBeTruthy();
    press(box, 'บันทึกของรางวัล');
    await waitFor(() => expect(writes()).toEqual([['POST', '/admin/rewards/1/file', ['file']]]));
  });

  it('a new wallpaper needs its file, opens after the upload, and a retry does not add it twice', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'เพิ่มของรางวัล' }));
    const box = await screen.findByRole('dialog');
    type(box, 'ชื่อของรางวัล', 'วอลเปเปอร์ใหม่');
    type(box, 'ใช้กี่ GP', '300');
    await chooseWallpaper(box);
    press(box, 'บันทึกของรางวัล');
    expect(within(box).getByText('เลือกไฟล์ที่ผู้เล่นจะได้ก่อน')).toBeTruthy();
    expect(calls).toEqual([]);

    pick(box, picture(400, 900));
    await within(box).findByText('เลือกแล้ว กดบันทึกเพื่อใช้รูปนี้');
    refuse = ({ path }) => (path.endsWith('/file') ? new ApiError('OFFLINE', 0) : null);
    press(box, 'บันทึกของรางวัล');
    expect(await within(box).findByText(/เชื่อมต่อเซิร์ฟเวอร์ไม่ได้/)).toBeTruthy();
    refuse = null;
    press(box, 'บันทึกของรางวัล');
    expect(await screen.findByText('เพิ่ม วอลเปเปอร์ใหม่ แล้ว')).toBeTruthy();
    const sent = writes();
    expect(sent.filter(([m, p]) => m === 'POST' && p === '/admin/rewards')).toEqual([
      [
        'POST',
        '/admin/rewards',
        {
          name_th: 'วอลเปเปอร์ใหม่',
          name_en: null,
          name_zh: null,
          kind: 'wallpaper',
          cost_gp: 300,
          stock: null,
          active: false,
        },
      ],
    ]);
    expect(sent.at(-1)?.[2]).toEqual({ active: true });
    expect(screen.getByRole('switch', { name: 'เปิดให้แลก วอลเปเปอร์ใหม่' }).getAttribute('aria-checked')).toBe('true');
  });
});

describe('shops tab', () => {
  it('shows staff and the discount of the range, and exports the same range', async () => {
    open('/admin/shops?tab=shops&from=2026-12-15&to=2026-12-21');
    const row = (await screen.findByText('ร้านกาแฟเรือนกระจก')).closest('tr') as HTMLElement;
    await waitFor(() => expect(within(row).getByText('690.00 บาท')).toBeTruthy());
    expect(within(row).getByText('2 คน')).toBeTruthy();
    expect(within(row).getByText('17 ครั้ง')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'ส่งออก CSV' }).getAttribute('href')).toContain(
      '/admin/shops/report.csv?from=2026-12-15&to=2026-12-21',
    );
  });

  it('keeps the numbers under the name, for narrow screens without the number columns', async () => {
    open('/admin/shops?tab=shops&from=2026-12-15&to=2026-12-21');
    const row = (await screen.findByRole('switch', { name: 'ร่วมรายการ ร้านกาแฟเรือนกระจก' })).closest('tr');
    const name = row?.querySelector('td');
    await waitFor(() => expect(name?.textContent).toContain('ใช้ 17 ครั้ง รวม 690.00 บาท'));
  });

  it('pauses a shop with its switch', async () => {
    open('/admin/shops?tab=shops');
    fireEvent.click(await screen.findByRole('switch', { name: 'ร่วมรายการ ร้านต้นไม้' }));
    expect(await screen.findByText('พัก ร้านต้นไม้ แล้ว ร้านสแกน QR ไม่ได้จนกว่าจะเปิดอีกครั้ง')).toBeTruthy();
    expect(writes()).toEqual([['PATCH', '/admin/shops/6', { active: false }]]);
  });

  it('a shop has no delete, only edit and staff', async () => {
    open('/admin/shops?tab=shops');
    fireEvent.click(await screen.findByRole('button', { name: 'จัดการ ร้านอาหารสวน' }));
    expect((await screen.findAllByRole('menuitem')).map((m) => m.textContent)).toEqual(['แก้ไขข้อมูลร้าน', 'พนักงานร้าน']);
  });

  it('edits the shop and reports a code that is taken', async () => {
    open('/admin/shops?tab=shops');
    const box = await manage('ร้านอาหารสวน', 'แก้ไขข้อมูลร้าน');
    type(box, 'รหัสร้าน', 'shop-3');
    press(box, 'บันทึกข้อมูลร้าน');
    expect(await within(box).findByText('รหัสร้านนี้มีร้านอื่นใช้แล้ว')).toBeTruthy();
    type(box, 'รหัสร้าน', 'garden-1');
    type(box, 'ที่ตั้งในสวน', '');
    press(box, 'บันทึกข้อมูลร้าน');
    expect(await screen.findByText('บันทึก ร้านอาหารสวน แล้ว')).toBeTruthy();
    expect(calls.at(-1)?.body).toEqual({ code: 'GARDEN-1', location_th: null });
  });

  it('adds a staff account and shows its password once', async () => {
    open('/admin/shops?tab=shops');
    const box = await manage('ร้านของที่ระลึก', 'พนักงานร้าน');
    expect(within(box).getByText('ดาวเรือง')).toBeTruthy();
    press(box, 'เพิ่มพนักงาน');
    type(box, 'ชื่อที่แสดง', 'ชบาแก้ว');
    type(box, 'ชื่อผู้ใช้', 'a b');
    press(box, 'เพิ่มบัญชี');
    expect(within(box).getByText(/ใช้ได้เฉพาะ a ถึง z/)).toBeTruthy();
    type(box, 'ชื่อผู้ใช้', 'chabakaew');
    press(box, 'เพิ่มบัญชี');
    expect(await within(box).findByText('Ka7mPq3xRt')).toBeTruthy();
    press(box, 'จดรหัสแล้ว');
    expect(await within(box).findByText('ชบาแก้ว')).toBeTruthy();
    expect(within(box).queryByText('Ka7mPq3xRt')).toBeNull();
  });

  it('asks before a password reset', async () => {
    open('/admin/shops?tab=shops');
    const box = await manage('ร้านกาแฟเรือนกระจก', 'พนักงานร้าน');
    press(box, 'รีเซ็ตรหัสของ มะลิ');
    expect(within(box).getByText(/รหัสเดิมใช้ไม่ได้ทันที/)).toBeTruthy();
    expect(calls).toEqual([]);
    press(box, 'สร้างรหัสใหม่');
    expect(await within(box).findByText('Ka7mPq3xRt')).toBeTruthy();
  });
});

describe('rank prizes tab', () => {
  let prizes: Record<string, unknown>[] = [];
  beforeEach(() => {
    prizes = [
      { board: 'daily', ranks: '1', gp: 300, item: 'ของที่ระลึกสวน', stock: 7 },
      { board: 'season', ranks: '2-10', gp: 2000 },
    ];
    answer = ({ method, path, body }) => {
      if (path !== '/admin/settings') return undefined;
      if (method === 'PUT') prizes = (body as { changes: { rank_prizes: typeof prizes } }).changes.rank_prizes;
      return { values: { rank_prizes: prizes }, meta: [] };
    };
  });

  it('edits one prize and keeps the rest of the table, its count left as it was', async () => {
    open('/admin/shops?tab=prizes');
    const row = (await screen.findByText('ของที่ระลึกสวน')).closest('tr') as HTMLElement;
    expect(within(row).getByText('อันดับ 1')).toBeTruthy();
    expect(row.querySelector('td')?.textContent).toContain('อันดับ 1 ได้ 300\u00a0GP');
    press(row, 'แก้ไข รายวัน อันดับ 1');
    const box = await screen.findByRole('dialog');
    type(box, 'GP โบนัส', '500');
    press(box, 'บันทึกรางวัลอันดับ');
    expect(await screen.findByText('บันทึกรางวัลอันดับแล้ว')).toBeTruthy();
    expect(calls).toEqual([
      {
        method: 'PUT',
        path: '/admin/settings',
        body: {
          changes: {
            rank_prizes: [
              { board: 'daily', ranks: '1', gp: 500, item: 'ของที่ระลึกสวน', stock: 7 },
              { board: 'season', ranks: '2-10', gp: 2000 },
            ],
          },
        },
      },
    ]);
  });

  it('refuses to save over a table somebody else changed meanwhile', async () => {
    open('/admin/shops?tab=prizes');
    fireEvent.click(await screen.findByRole('button', { name: 'แก้ไข รายวัน อันดับ 1' }));
    const box = await screen.findByRole('dialog');
    type(box, 'GP โบนัส', '500');
    prizes = prizes.slice(1);
    press(box, 'บันทึกรางวัลอันดับ');
    expect(await within(box).findByText(/มีคนแก้ตารางนี้ไปแล้ว/)).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it('checks the rank and asks before a delete', async () => {
    open('/admin/shops?tab=prizes');
    await screen.findByText('ของที่ระลึกสวน');
    fireEvent.click(screen.getByRole('button', { name: 'เพิ่มรางวัลอันดับ' }));
    let box = await screen.findByRole('dialog');
    type(box, 'อันดับ', '10-2');
    press(box, 'บันทึกรางวัลอันดับ');
    expect(within(box).getByText('ใส่อันดับเป็นตัวเลข เช่น 1 หรือ 2-10')).toBeTruthy();
    press(box, 'ยกเลิก');
    fireEvent.click(screen.getByRole('button', { name: 'ลบ รายวัน อันดับ 1' }));
    box = await screen.findByRole('dialog');
    expect(within(box).getByText('รายวัน อันดับ 1')).toBeTruthy();
    press(box, 'ลบรางวัลอันดับ');
    await waitFor(() => expect(screen.queryByText('ของที่ระลึกสวน')).toBeNull());
    expect(prizes).toEqual([{ board: 'season', ranks: '2-10', gp: 2000 }]);
  });
});
