import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminStationContent, AdminStationContentSave } from '@bcq/shared';
import en from '../../../../public/locales/en.json';
import th from '../../../../public/locales/th.json';
import zh from '../../../../public/locales/zh.json';

const gets: string[] = [];
const puts: AdminStationContentSave[] = [];
let content: AdminStationContent;
let putReply: (body: AdminStationContentSave) => Promise<AdminStationContent>;
let broken = false;
let client: QueryClient;
let uploadReply: () => Promise<{ url: string }>;

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => {
        gets.push(path);
        if (path === '/admin/me') return { id: 1, username: 'somsri', display_name: 'สมศรี', role: 'staff' };
        if (path === '/admin/stations/1/content' && broken) throw new real.ApiError('OFFLINE', 0);
        if (path === '/admin/stations/1/content') return structuredClone(content);
        throw new real.ApiError('NOT_FOUND', 404);
      }),
      put: vi.fn(async (_path: string, body: AdminStationContentSave) => {
        puts.push(body);
        return putReply(body);
      }),
      upload: vi.fn(async () => uploadReply()),
    },
  };
});

const { ApiError } = await import('@/api/client');
const { default: i18n } = await import('@/i18n');
const { default: AdminStationConfig } = await import('./index');

function base(): AdminStationContent {
  return {
    station_id: 1,
    revision: 0,
    updated_at: null,
    game: 'pitcher',
    intro: null,
    house_name: { th: 'พืชกินแมลง', en: 'Carnivorous', zh: '' },
    mascot: 'pruk',
    facts: { th: ['', '', ''], en: ['', '', ''], zh: ['', '', ''] },
    season: { id: 1, name_th: 'ฤดูกาลที่ 1', editable: true, has_card: true },
    preview: {
      mode: 'medium',
      params: { seconds: 60 },
      max_atk: 100,
      plays_per_day: 3,
      card_fact: { th: '', en: '', zh: '' },
      fallback_lang: 'en',
    },
  };
}

function open() {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/stations/station-1']}>
        <Routes>
          <Route path="/admin/stations/:target" element={<AdminStationConfig />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const field = (name: RegExp) => screen.findByRole('textbox', { name }) as Promise<HTMLInputElement>;
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const publish = () => button('เผยแพร่ให้ผู้เล่นเห็น');
const preview = async () => (await screen.findByRole('img', { name: 'ตัวอย่างหน้าจอผู้เล่น' })) as HTMLElement;

beforeAll(async () => {
  await i18n.init({
    lng: 'th',
    resources: { th: { translation: th }, en: { translation: en }, zh: { translation: zh } },
    keySeparator: false,
    nsSeparator: false,
    interpolation: { escapeValue: false },
  });
});

beforeEach(() => {
  gets.length = 0;
  puts.length = 0;
  broken = false;
  content = base();
  putReply = async (body) => {
    content = { ...content, ...body, revision: content.revision + 1 } as AdminStationContent;
    return structuredClone(content);
  };
  uploadReply = async () => ({ url: '/uploads/stations/s1-0123456789abcdef.webp' });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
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

describe('station detail editor', () => {
  it('fills the form with the texts players see now and has nothing to publish', async () => {
    open();
    expect((await field(/^ชื่อเกม/)).value).toBe(th.gameintro_s1_title);
    expect(screen.getByRole('heading', { level: 1, name: 'สถานี 1 พืชกินแมลง' })).toBeTruthy();
    expect(screen.getByText('ตรงกับที่ผู้เล่นเห็นตอนนี้')).toBeTruthy();
    expect(publish().disabled).toBe(true);
    expect(button('คืนค่าเดิม').disabled).toBe(true);
  });

  it('shows what is typed on the player page at once, without asking the server for anything more', async () => {
    open();
    const title = await field(/^ชื่อเกม/);
    const phone = await preview();
    await within(phone).findByText(th.gameintro_s1_title);
    const before = gets.length;
    fireEvent.change(title, { target: { value: 'หม้อหิวข้าว' } });
    expect(within(phone).getByText('หม้อหิวข้าว')).toBeTruthy();
    fireEvent.focus(await field(/^ชื่อโรงเรือน/));
    fireEvent.change(await field(/^คำอธิบายพืช บรรทัดที่ 1/), { target: { value: 'กับดักเป็นหม้อ' } });
    expect(within(phone).getByText('กับดักเป็นหม้อ')).toBeTruthy();
    expect(within(phone).getByText('พืชกินแมลง')).toBeTruthy();
    expect(gets).toHaveLength(before);
  });

  it('keeps each language apart and falls back to the text of the game when a box is emptied', async () => {
    open();
    fireEvent.change(await field(/^ชื่อเกม/), { target: { value: 'หม้อหิวข้าว' } });
    fireEvent.click(button('English'));
    const title = await field(/^ชื่อเกม/);
    expect(title.value).toBe(en.gameintro_s1_title);
    fireEvent.change(title, { target: { value: '' } });
    expect(within(await preview()).getByText(en.gameintro_s1_title)).toBeTruthy();
    expect(title.placeholder).toBe(en.gameintro_s1_title);
    fireEvent.click(publish());
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].revision).toBe(0);
    expect(puts[0].intro?.title).toEqual({ th: 'หม้อหิวข้าว' });
    expect(Object.keys(puts[0]).sort()).toEqual(['intro', 'revision']);
    expect(await screen.findByText('ตรงกับที่ผู้เล่นเห็นตอนนี้')).toBeTruthy();
  });

  it('a text that is too long is marked and stops publishing, in the language where it is', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'English' }));
    fireEvent.change(await field(/^ชื่อเกม/), { target: { value: 'A title that is far too long' } });
    expect(screen.getByText('ยาวเกิน 20 ตัวอักษร')).toBeTruthy();
    fireEvent.click(button('ไทย'));
    fireEvent.click(publish());
    expect(await screen.findByText('ยังเผยแพร่ไม่ได้ แก้ช่องที่มีกรอบแดงในภาษาอังกฤษก่อน')).toBeTruthy();
    expect(button('English').getAttribute('aria-pressed')).toBe('true');
    expect(puts).toEqual([]);
  });

  it('changes a picture from the list or from an uploaded file, and marks a rule as forbidden', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'เปลี่ยนภาพข้อ 1' }));
    fireEvent.click(await screen.findByRole('button', { name: 'กบ' }));
    fireEvent.click(button('เปลี่ยนภาพข้อ 2'));
    fireEvent.change(await screen.findByLabelText('ไฟล์ภาพ'), {
      target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
    });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'เปลี่ยนภาพข้อ 2' })).toBeNull());
    fireEvent.click(screen.getByRole('checkbox', { name: 'ข้อ 1 เป็นข้อห้าม' }));
    fireEvent.click(publish());
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0].intro?.rules.slice(0, 2)).toEqual([
      { img: 'frog', no: true, text: {} },
      { img: '/uploads/stations/s1-0123456789abcdef.webp', no: false, text: {} },
    ]);
  });

  it('says in the picture list why a file was refused', async () => {
    uploadReply = async () => {
      throw new ApiError('IMAGE_INVALID', 400);
    };
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'เปลี่ยนภาพข้อ 1' }));
    fireEvent.change(await screen.findByLabelText('ไฟล์ภาพ'), {
      target: { files: [new File(['x'], 'a.gif', { type: 'image/gif' })] },
    });
    expect(await screen.findByText('เปิดไฟล์นี้ไม่ได้ ใช้ไฟล์ JPG, PNG หรือ WebP')).toBeTruthy();
  });

  it('says so on the page when the picture list was closed before an upload failed', async () => {
    let fail: (e: Error) => void = () => undefined;
    uploadReply = () => new Promise((_, reject) => (fail = reject));
    open();
    const opener = await screen.findByRole('button', { name: 'เปลี่ยนภาพข้อ 1' });
    fireEvent.click(opener);
    fireEvent.change(await screen.findByLabelText('ไฟล์ภาพ'), {
      target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] },
    });
    await waitFor(() => expect(button('อัปโหลดภาพใหม่').disabled).toBe(true));
    fireEvent.click(opener);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'เปลี่ยนภาพข้อ 1' })).toBeNull());
    await act(async () => fail(new ApiError('IMAGE_INVALID', 400)));
    expect(await screen.findByText('เปลี่ยนภาพข้อ 1 ไม่สำเร็จ เปิดไฟล์นี้ไม่ได้ ใช้ไฟล์ JPG, PNG หรือ WebP')).toBeTruthy();
  });

  it('when someone else published first, keeps what was typed until the latest version is loaded', async () => {
    putReply = async () => {
      content = { ...base(), revision: 5, house_name: { th: 'ชื่อใหม่', en: '', zh: '' } };
      throw new ApiError('CONTENT_CHANGED', 409, 'x', { revision: 5 });
    };
    open();
    const title = await field(/^ชื่อเกม/);
    fireEvent.change(title, { target: { value: 'หม้อหิวข้าว' } });
    fireEvent.click(publish());
    expect(await screen.findByText(/มีคนแก้สถานีนี้ไปก่อนแล้ว/)).toBeTruthy();
    expect(title.value).toBe('หม้อหิวข้าว');
    expect(publish().disabled).toBe(true);
    fireEvent.click(button('โหลดข้อมูลล่าสุด'));
    await waitFor(async () => expect((await field(/^ชื่อโรงเรือน/)).value).toBe('ชื่อใหม่'));
    expect(title.value).toBe(th.gameintro_s1_title);
  });

  it('keeps what was typed when loading the texts again fails', async () => {
    open();
    fireEvent.change(await field(/^ชื่อเกม/), { target: { value: 'หม้อหิวข้าว' } });
    broken = true;
    await act(async () => {
      await client.refetchQueries({ queryKey: ['admin', 'station-content'] });
      await new Promise((shown) => setTimeout(shown, 20));
    });
    expect((await field(/^ชื่อเกม/)).value).toBe('หม้อหิวข้าว');
    expect(screen.queryByRole('button', { name: 'ลองโหลดอีกครั้ง' })).toBeNull();
  });

  it('keeps what was typed and says so when the latest version cannot be loaded', async () => {
    putReply = async () => {
      broken = true;
      throw new ApiError('CONTENT_CHANGED', 409, 'x', { revision: 5 });
    };
    open();
    const title = await field(/^ชื่อเกม/);
    fireEvent.change(title, { target: { value: 'หม้อหิวข้าว' } });
    fireEvent.click(publish());
    await screen.findByText(/มีคนแก้สถานีนี้ไปก่อนแล้ว/);
    fireEvent.click(button('โหลดข้อมูลล่าสุด'));
    expect(await screen.findByText(/ยังโหลดข้อมูลล่าสุดไม่ได้/)).toBeTruthy();
    expect((await field(/^ชื่อเกม/)).value).toBe('หม้อหิวข้าว');
    expect(button('โหลดข้อมูลล่าสุด').disabled).toBe(false);
  });

  it('asks before undoing, then puts every language back', async () => {
    open();
    const title = await field(/^ชื่อเกม/);
    fireEvent.change(title, { target: { value: 'หม้อหิวข้าว' } });
    fireEvent.click(button('คืนค่าเดิม'));
    expect(title.value).toBe('หม้อหิวข้าว');
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'คืนค่าเดิม' }));
    expect(title.value).toBe(th.gameintro_s1_title);
    expect(puts).toEqual([]);
  });

  it('locks the mascot and the plant lines with a reason when the station has no card this season', async () => {
    content.season.has_card = false;
    open();
    expect((await field(/^คำอธิบายพืช บรรทัดที่ 1/)).disabled).toBe(true);
    expect(button('น้องบัว').disabled).toBe(true);
    expect(screen.getByText(/สถานีนี้ยังไม่มีการ์ดในฤดูกาล/)).toBeTruthy();
    expect((await field(/^ชื่อเกม/)).disabled).toBe(false);
  });

  it('keeps what was typed while the difficulty tab is open', async () => {
    open();
    fireEvent.change(await field(/^ชื่อเกม/), { target: { value: 'หม้อหิวข้าว' } });
    fireEvent.click(screen.getByRole('tab', { name: 'ความยาก' }));
    fireEvent.click(screen.getByRole('tab', { name: 'รายละเอียดเกม' }));
    expect((await field(/^ชื่อเกม/)).value).toBe('หม้อหิวข้าว');
  });
});
