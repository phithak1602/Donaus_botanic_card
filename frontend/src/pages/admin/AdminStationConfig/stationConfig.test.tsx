import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultGameBlock } from '@bcq/shared';
import type {
  AdminConfigDraft,
  AdminConfigVersion,
  AdminConfigVersionsPage,
  AdminGameConfigDetail,
  AdminStationRow,
  GameConfig,
} from '@bcq/shared';

type Handler = (path: string, body?: unknown) => Promise<unknown>;

const calls: { method: string; path: string; body?: unknown }[] = [];
let getReply: Handler = async () => undefined;
let putReply: Handler = async () => undefined;
let postReply: Handler = async () => undefined;
let delReply: Handler = async () => ({ ok: true });

vi.mock('@/api/client', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/api/client')>();
  const record = (method: string, reply: () => Handler) => async (path: string, body?: unknown) => {
    calls.push({ method, path, body });
    return reply()(path, body);
  };
  return {
    ...real,
    api: {
      ...real.api,
      get: vi.fn(async (path: string) => getReply(path)),
      put: vi.fn(record('PUT', () => putReply)),
      post: vi.fn(record('POST', () => postReply)),
      del: vi.fn(record('DELETE', () => delReply)),
      patch: vi.fn(record('PATCH', () => async () => ({}))),
    },
  };
});

const { ApiError } = await import('@/api/client');
const { default: AdminStationConfig } = await import('./index');
const { markTourSeen } = await import('@/components/GuideTour');
const { adminTourKey } = await import('../_shared/AdminTour');

const pitcher = defaultGameBlock('pitcher');
const quiz = defaultGameBlock('fb_quiz');

function baseConfig(): GameConfig {
  return {
    game: 'pitcher',
    fallback_game: 'fb_quiz',
    difficulty: { pitcher: structuredClone(pitcher.difficulty), fb_quiz: structuredClone(quiz.difficulty) },
    step_rules: { pitcher: structuredClone(pitcher.step_rule), fb_quiz: structuredClone(quiz.step_rule) },
  };
}

function version(no: number, config: GameConfig, patch: Partial<AdminConfigVersion> = {}): AdminConfigVersion {
  return {
    version_no: no,
    config,
    effective_at: '2026-12-01T00:00:00+07:00',
    cancelled_at: null,
    note: null,
    created_by_name: 'สมศรี',
    created_at: '2026-11-30T03:00:00.000Z',
    source_version_no: null,
    ...patch,
  };
}

function draftOf(config: GameConfig, patch: Partial<AdminConfigDraft> = {}): AdminConfigDraft {
  return {
    config,
    base_version_no: 2,
    revision: 4,
    updated_by_name: 'สมศรี',
    updated_at: '2026-12-17T03:00:00.000Z',
    warnings: [],
    reference: {},
    ...patch,
  };
}

function detailOf(patch: Partial<AdminGameConfigDetail> = {}): AdminGameConfigDetail {
  return {
    target: 'station-1',
    name_th: 'จุดที่ 1 ต้นไม้กินแมลง',
    live: version(2, baseConfig(), { note: 'เพิ่มเวลาให้เด็กเล็ก' }),
    pending: null,
    draft: null,
    specs: {},
    fallback_options: ['fb_quiz', 'fb_spotdiff'],
    stats: { 2: {} },
    card: { template_id: 101, plant_name_th: 'ต้นกาบหอยแครง', review_status: 'approved' },
    ...patch,
  };
}

const station: AdminStationRow = {
  id: 1,
  name: { th: 'ไม้กินแมลง', en: 'Carnivorous', zh: '食虫' },
  game: 'pitcher',
  fallback_game: 'fb_quiz',
  force_fallback: false,
  active: true,
  closed_reason: null,
  lat: null,
  lng: null,
  plant_change: 'fixed',
  checkins_today: 4,
  updated_at: '2026-12-17T03:00:00.000Z',
  active_now: 2,
} as unknown as AdminStationRow;

let detail: AdminGameConfigDetail = detailOf();
let history: AdminConfigVersionsPage = { versions: [], has_more: false };

function defaultGet(path: string): Promise<unknown> {
  if (path === '/admin/me') return Promise.resolve({ id: 1, username: 'somsri', display_name: 'สมศรี', role: 'staff' });
  if (path === '/admin/stations') return Promise.resolve([station]);
  if (path === '/admin/reviews/badge' || path.startsWith('/admin/review')) return Promise.resolve({ count: 0 });
  if (path.startsWith('/admin/game-config/station-1/versions')) return Promise.resolve(history);
  if (path === '/admin/game-config/station-1') return Promise.resolve(detail);
  return Promise.reject(new ApiError('NOT_FOUND', 404));
}

function view(target = 'station-1') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/admin/stations/${target}`]}>
        <Routes>
          <Route path="/admin/stations/:target" element={<AdminStationConfig />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const draftCard = () => screen.getByRole('region', { name: /^ร่าง/ });
const secondsEasy = () => within(draftCard()).getByRole('textbox', { name: 'เวลา ง่าย ตีแมลงลงหม้อ' });

beforeEach(() => {
  calls.length = 0;
  markTourSeen(adminTourKey(1));
  Element.prototype.scrollIntoView = vi.fn();
  detail = detailOf();
  history = {
    versions: [
      version(2, baseConfig(), { note: 'เพิ่มเวลาให้เด็กเล็ก' }),
      version(1, baseConfig(), { created_by_name: null }),
    ],
    has_more: false,
  };
  getReply = defaultGet;
  putReply = async (_path, body) => draftOf((body as { config: GameConfig }).config, { revision: 5 });
  postReply = async () => version(3, baseConfig(), { effective_at: '2026-12-18T00:00:00+07:00' });
  delReply = async () => ({ ok: true });
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

afterEach(cleanup);

describe('station game config page', () => {
  it('renders four states', async () => {
    getReply = (path) => (path.startsWith('/admin/game-config') ? new Promise(() => undefined) : defaultGet(path));
    view();
    expect(await screen.findByRole('status', { name: 'กำลังโหลดหน้าด่าน' })).toBeTruthy();
    cleanup();

    let fail = true;
    getReply = (path) =>
      path === '/admin/game-config/station-1' && fail
        ? Promise.reject(new ApiError('HTTP_500', 500))
        : defaultGet(path);
    view();
    expect((await screen.findByRole('alert')).textContent).toContain('ระบบขัดข้อง');
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'ลองโหลดอีกครั้ง' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'จุดที่ 1 ต้นไม้กินแมลง' })).toBeTruthy();
    expect(screen.getByText('ฉบับที่ 2 ยังไม่มีผลเล่น')).toBeTruthy();
    expect(screen.getByRole('region', { name: 'ใช้อยู่: ฉบับที่ 2' })).toBeTruthy();
    cleanup();

    view('station-99');
    expect(await screen.findByText('ไม่พบด่านนี้')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'กลับไปหน้าสถานีและเกม' })).toBeTruthy();
  });

  it('creating a draft copies the live values', async () => {
    view();
    fireEvent.click(await screen.findByRole('button', { name: 'แก้ค่าเกม' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      method: 'PUT',
      path: '/admin/game-config/station-1/draft',
      body: { config: detail.live.config, revision: null },
    });
  });

  it('changed field shows the old value', async () => {
    const cfg = baseConfig();
    cfg.difficulty.pitcher!.easy.seconds = 80;
    detail = detailOf({ draft: draftOf(cfg) });
    view();
    expect(((await screen.findByRole('textbox', { name: 'เวลา ง่าย ตีแมลงลงหม้อ' })) as HTMLInputElement).value).toBe(
      '80',
    );
    expect(within(draftCard()).getByText('เดิม 75 วินาที')).toBeTruthy();
    expect(within(draftCard()).queryAllByText(/^เดิม /)).toHaveLength(1);
  });

  it('out-of-range change shows the reason under the field and blocks publish', async () => {
    detail = detailOf({ draft: draftOf(baseConfig()) });
    view();
    const input = await screen.findByRole('textbox', { name: 'เวลา ง่าย ตีแมลงลงหม้อ' });
    fireEvent.change(input, { target: { value: '5' } });
    expect(within(draftCard()).queryByText('เวลา อยู่นอกช่วงที่กำหนด')).toBeNull();
    fireEvent.blur(input);
    expect(within(draftCard()).getByText('เวลา อยู่นอกช่วงที่กำหนด')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'เผยแพร่ฉบับนี้' }));
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกร่าง' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(calls).toEqual([]);
    expect(secondsEasy()).toHaveProperty('value', '5');
  });

  it('grandfathered value shows the warning and allows save', async () => {
    const old = baseConfig();
    old.difficulty.pitcher!.easy.seconds = 400;
    detail = detailOf({ live: version(2, old), draft: draftOf(structuredClone(old)) });
    view();
    await screen.findByRole('textbox', { name: 'เวลา ง่าย ตีแมลงลงหม้อ' });
    expect(within(draftCard()).getByText('เวลา อยู่นอกช่วงที่กำหนด (ค่าเดิม ใช้ต่อได้)')).toBeTruthy();
    const medium = within(draftCard()).getByRole('textbox', { name: 'เวลา ปานกลาง ตีแมลงลงหม้อ' });
    fireEvent.change(medium, { target: { value: '65' } });
    fireEvent.blur(medium);
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกร่าง' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    const sent = calls[0].body as { config: GameConfig; revision: number };
    expect(sent.revision).toBe(4);
    expect(sent.config.difficulty.pitcher!.easy.seconds).toBe(400);
    expect(sent.config.difficulty.pitcher!.medium.seconds).toBe(65);
  });

  it('a choice keeps the number type of the stored value', async () => {
    detail = detailOf({ draft: draftOf(baseConfig()) });
    view();
    fireEvent.click(await screen.findByRole('combobox', { name: 'จำนวนผึ้ง ปานกลาง ตีแมลงลงหม้อ: ปานกลาง' }));
    fireEvent.click(screen.getByRole('option', { name: 'ไม่มี' }));
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกร่าง' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    const sent = calls[0].body as { config: GameConfig };
    expect(sent.config.difficulty.pitcher!.medium.bees).toBe(0);
  });

  it('publish now asks for confirmation', async () => {
    detail = detailOf({ draft: draftOf(baseConfig()) });
    view();
    fireEvent.click(await screen.findByRole('combobox', { name: 'เวลามีผล: เที่ยงคืนนี้ (แนะนำ)' }));
    fireEvent.click(screen.getByRole('option', { name: 'ทันที' }));
    fireEvent.click(screen.getByRole('button', { name: 'เผยแพร่ฉบับนี้' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('จุดที่ 1 ต้นไม้กินแมลง');
    expect(dialog.textContent).toContain('ผู้เล่นที่สแกนด่านไปแล้วยังเล่นด้วยค่าเดิม');
    expect(calls).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'เผยแพร่ทันที' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      method: 'POST',
      path: '/admin/game-config/station-1/publish',
      body: { base_version_no: 2, revision: 4, effective: 'now' },
    });
  });

  it('publishing right after saving sends the revision the save returned', async () => {
    detail = detailOf({ draft: draftOf(baseConfig()) });
    view();
    const input = await screen.findByRole('textbox', { name: 'เวลา ง่าย ตีแมลงลงหม้อ' });
    fireEvent.change(input, { target: { value: '90' } });
    fireEvent.blur(input);
    fireEvent.click(screen.getByRole('button', { name: 'เผยแพร่ฉบับนี้' }));
    await waitFor(() => expect(calls.map((c) => c.method)).toEqual(['PUT', 'POST']));
    expect(calls[1].body).toEqual({ base_version_no: 2, revision: 5, effective: 'midnight' });
  });

  it('409 VERSION_CHANGED shows the Thai message and keeps the form', async () => {
    detail = detailOf({ draft: draftOf(baseConfig()) });
    postReply = async () => {
      throw new ApiError('VERSION_CHANGED', 409, 'x', { version_no: 3 });
    };
    view();
    const input = await screen.findByRole('textbox', { name: 'เวลา ง่าย ตีแมลงลงหม้อ' });
    fireEvent.change(input, { target: { value: '90' } });
    fireEvent.blur(input);
    fireEvent.click(screen.getByRole('button', { name: 'เผยแพร่ฉบับนี้' }));
    expect(
      await within(draftCard()).findByText('มีคนเผยแพร่ฉบับใหม่ไปก่อนแล้ว ร่างนี้สร้างจากฉบับเก่า เริ่มร่างใหม่จากฉบับล่าสุด'),
    ).toBeTruthy();
    expect(calls.map((c) => c.method)).toEqual(['PUT', 'POST']);
    expect(secondsEasy()).toHaveProperty('value', '90');
    expect(within(draftCard()).getByRole('button', { name: 'เริ่มร่างใหม่จากฉบับล่าสุด' })).toBeTruthy();
  });

  it('a draft changed by someone else loads the latest draft and says so', async () => {
    detail = detailOf({ draft: draftOf(baseConfig()) });
    const theirs = baseConfig();
    theirs.difficulty.pitcher!.easy.seconds = 70;
    putReply = async () => {
      throw new ApiError('DRAFT_CHANGED', 409, 'x', { draft: draftOf(theirs, { revision: 6 }) });
    };
    view();
    const input = await screen.findByRole('textbox', { name: 'เวลา ง่าย ตีแมลงลงหม้อ' });
    fireEvent.change(input, { target: { value: '90' } });
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกร่าง' }));
    expect(
      await within(draftCard()).findByText('มีคนบันทึกร่างนี้ไปก่อนแล้ว โหลดร่างล่าสุดมาให้แล้ว ตรวจแล้วบันทึกอีกครั้ง'),
    ).toBeTruthy();
    expect(secondsEasy()).toHaveProperty('value', '70');
  });

  it('a draft gone because someone published explains the newer version and offers only to start over', async () => {
    detail = detailOf({ draft: draftOf(baseConfig()) });
    putReply = async () => {
      detail = detailOf({ live: version(3, baseConfig()), stats: { 3: {} } });
      throw new ApiError('DRAFT_CHANGED', 409, 'x', { draft: null });
    };
    view();
    const input = await screen.findByRole('textbox', { name: 'เวลา ง่าย ตีแมลงลงหม้อ' });
    fireEvent.change(input, { target: { value: '90' } });
    fireEvent.blur(input);
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกร่าง' }));
    expect(
      await within(draftCard()).findByText(
        'มีคนเผยแพร่ฉบับที่ 3 หลังจากร่างนี้สร้างจากฉบับที่ 2 ร่างนี้จึงเผยแพร่ไม่ได้ กดเริ่มร่างใหม่จากฉบับล่าสุดแล้วแก้ค่าอีกครั้ง',
      ),
    ).toBeTruthy();
    expect(within(draftCard()).queryByText(/มีคนทิ้งร่างนี้ไปแล้ว/)).toBeNull();
    expect(within(draftCard()).getByRole('button', { name: 'เริ่มร่างใหม่จากฉบับล่าสุด' })).toBeTruthy();
    expect(within(draftCard()).queryByRole('button', { name: 'เผยแพร่ฉบับนี้' })).toBeNull();
    expect(secondsEasy()).toHaveProperty('value', '90');
    fireEvent.click(within(draftCard()).getByRole('button', { name: 'บันทึกร่าง' }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect((calls[1].body as { revision: number | null }).revision).toBe(4);
  });

  it('starting over after the draft was published away loads a fresh draft from the newer version', async () => {
    detail = detailOf({ draft: draftOf(baseConfig()) });
    const v3 = baseConfig();
    v3.difficulty.pitcher!.easy.seconds = 100;
    putReply = async () => {
      detail = detailOf({ live: version(3, v3), stats: { 3: {} } });
      throw new ApiError('DRAFT_CHANGED', 409, 'x', { draft: null });
    };
    view();
    const input = await screen.findByRole('textbox', { name: 'เวลา ง่าย ตีแมลงลงหม้อ' });
    fireEvent.change(input, { target: { value: '90' } });
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกร่าง' }));
    const restart = await within(draftCard()).findByRole('button', { name: 'เริ่มร่างใหม่จากฉบับล่าสุด' });
    putReply = async (_path, body) => {
      const d = draftOf((body as { config: GameConfig }).config, { base_version_no: 3, revision: 1 });
      detail = detailOf({ live: version(3, v3), stats: { 3: {} }, draft: d });
      return d;
    };
    fireEvent.click(restart);
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'ทิ้งร่างนี้แล้วเริ่มใหม่' }));
    await waitFor(() => expect(calls.map((c) => c.method)).toEqual(['PUT', 'DELETE', 'PUT']));
    expect(calls[2].body).toEqual({ config: v3, revision: null });
    expect(await within(draftCard()).findByRole('button', { name: 'เผยแพร่ฉบับนี้' })).toBeTruthy();
    expect(secondsEasy()).toHaveProperty('value', '100');
  });

  it('a draft someone discarded on the same version can be saved again from the values typed', async () => {
    detail = detailOf({ draft: draftOf(baseConfig()) });
    putReply = async () => {
      detail = detailOf();
      throw new ApiError('DRAFT_CHANGED', 409, 'x', { draft: null });
    };
    view();
    const input = await screen.findByRole('textbox', { name: 'เวลา ง่าย ตีแมลงลงหม้อ' });
    fireEvent.change(input, { target: { value: '90' } });
    fireEvent.blur(input);
    fireEvent.click(screen.getByRole('button', { name: 'บันทึกร่าง' }));
    expect(await within(draftCard()).findByText('มีคนทิ้งร่างนี้ไปแล้ว กดบันทึกร่างเพื่อเริ่มร่างใหม่จากค่าที่กรอกไว้')).toBeTruthy();
    expect(secondsEasy()).toHaveProperty('value', '90');
    putReply = async (_path, body) => draftOf((body as { config: GameConfig }).config, { revision: 1 });
    fireEvent.click(within(draftCard()).getByRole('button', { name: 'บันทึกร่าง' }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect((calls[1].body as { revision: number | null }).revision).toBeNull();
  });

  it('history reuse calls reuse with the version number', async () => {
    view();
    const row = (await screen.findByText('ฉบับที่ 1')).closest('tr') as HTMLElement;
    expect(
      within(screen.getByText('ฉบับที่ 2', { selector: 'td *, td' }).closest('tr') as HTMLElement).queryByRole('button'),
    ).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: 'ใช้ฉบับนี้อีกครั้ง' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'ใช้ฉบับที่ 1 อีกครั้ง' }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({
      method: 'POST',
      path: '/admin/game-config/station-1/versions/1/reuse',
      body: { effective: 'midnight' },
    });
  });

  it('a draft copied from a pending version says to wait, then explains the dead end once that version is cancelled', async () => {
    const draft = draftOf(baseConfig(), { base_version_no: 3 });
    detail = detailOf({ pending: version(3, baseConfig(), { effective_at: '2026-12-18T00:00:00+07:00' }), draft });
    postReply = async (path) => {
      if (path === '/admin/game-config/station-1/versions/3/cancel') detail = detailOf({ draft });
      return version(3, baseConfig(), { cancelled_at: '2026-12-17T04:00:00.000Z' });
    };
    view();
    await screen.findByRole('textbox', { name: 'เวลา ง่าย ตีแมลงลงหม้อ' });
    expect(within(draftCard()).getByText(/เผยแพร่ร่างนี้ได้หลังฉบับที่ 3 มีผล/)).toBeTruthy();
    expect(within(draftCard()).queryByText(/ยกเลิกฉบับนั้นก่อน/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'ยกเลิกฉบับที่รอมีผล' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('ร่างที่คัดลอกจากฉบับที่ 3 จะเผยแพร่ไม่ได้');
    fireEvent.click(within(dialog).getByRole('button', { name: 'ยกเลิกฉบับที่รอมีผล' }));
    expect(
      await within(draftCard()).findByText(
        'ฉบับที่ 3 ที่ร่างนี้คัดลอกมาถูกยกเลิกแล้ว ร่างนี้จึงเผยแพร่ไม่ได้ กดเริ่มร่างใหม่จากฉบับล่าสุด (ฉบับที่ 2) แล้วแก้ค่าอีกครั้ง',
      ),
    ).toBeTruthy();
    expect(within(draftCard()).getByRole('button', { name: 'เริ่มร่างใหม่จากฉบับล่าสุด' })).toBeTruthy();
    expect(within(draftCard()).queryByRole('button', { name: 'เผยแพร่ฉบับนี้' })).toBeNull();
  });

  it('a draft from an older version explains why it cannot be published as soon as the page opens', async () => {
    detail = detailOf({ live: version(3, baseConfig()), stats: { 3: {} }, draft: draftOf(baseConfig()) });
    view();
    await screen.findByRole('textbox', { name: 'เวลา ง่าย ตีแมลงลงหม้อ' });
    expect(
      within(draftCard()).getByText(
        'มีคนเผยแพร่ฉบับที่ 3 หลังจากร่างนี้สร้างจากฉบับที่ 2 ร่างนี้จึงเผยแพร่ไม่ได้ กดเริ่มร่างใหม่จากฉบับล่าสุดแล้วแก้ค่าอีกครั้ง',
      ),
    ).toBeTruthy();
    const input = secondsEasy();
    fireEvent.change(input, { target: { value: '90' } });
    expect(within(draftCard()).getByText(/มีคนเผยแพร่ฉบับที่ 3/)).toBeTruthy();
  });

  it('starting over asks first and names how many edits are lost', async () => {
    const cfg = baseConfig();
    cfg.difficulty.pitcher!.easy.seconds = 80;
    cfg.difficulty.pitcher!.hard.seconds = 50;
    detail = detailOf({ live: version(3, baseConfig()), stats: { 3: {} }, draft: draftOf(cfg) });
    delReply = async () => {
      detail = detailOf({ live: version(3, baseConfig()), stats: { 3: {} } });
      return { ok: true };
    };
    putReply = async (_path, body) => {
      const d = draftOf((body as { config: GameConfig }).config, { base_version_no: 3, revision: 1 });
      detail = detailOf({ live: version(3, baseConfig()), stats: { 3: {} }, draft: d });
      return d;
    };
    view();
    await screen.findByRole('textbox', { name: 'เวลา ง่าย ตีแมลงลงหม้อ' });
    fireEvent.click(within(draftCard()).getByRole('button', { name: 'เริ่มร่างใหม่จากฉบับล่าสุด' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('2 ช่องที่ต่างจากฉบับที่ 3');
    await new Promise((r) => setTimeout(r, 20));
    expect(calls).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: 'ทิ้งร่างนี้แล้วเริ่มใหม่' }));
    await waitFor(() => expect(calls.map((c) => c.method)).toEqual(['DELETE', 'PUT']));
    expect(calls[1].body).toEqual({ config: baseConfig(), revision: null });
  });

  it('a new fallback checked against the server reference can be saved and published', async () => {
    const spot = defaultGameBlock('fb_spotdiff');
    const refDifficulty = structuredClone(spot.difficulty);
    refDifficulty.easy.differences = 5;
    const cfg = baseConfig();
    delete cfg.difficulty.fb_quiz;
    delete cfg.step_rules.fb_quiz;
    cfg.fallback_game = 'fb_spotdiff';
    cfg.difficulty.fb_spotdiff = {
      easy: { differences: 5, seconds: 120 },
      medium: { differences: 8, seconds: 90 },
      hard: { differences: 10, seconds: 75 },
    };
    cfg.step_rules.fb_spotdiff = { param: 'differences', type: 'ratio_of_param' };
    const reference = { fb_spotdiff: { difficulty: refDifficulty, step_rule: spot.step_rule } };
    detail = detailOf({ draft: draftOf(cfg, { reference }) });
    putReply = async (_path, body) => draftOf((body as { config: GameConfig }).config, { revision: 5, reference });
    view();
    const input = await screen.findByRole('textbox', { name: 'เวลา ง่าย ตีแมลงลงหม้อ' });
    fireEvent.change(input, { target: { value: '90' } });
    fireEvent.blur(input);
    fireEvent.click(screen.getByRole('button', { name: 'เผยแพร่ฉบับนี้' }));
    await waitFor(() => expect(calls.map((c) => c.method)).toEqual(['PUT', 'POST']));
    expect(within(draftCard()).queryByText(/^จุดต่าง ผูกกับกติกาคะแนน/)).toBeNull();
    expect(within(draftCard()).queryByText('กติกาการให้ขั้นของเกมนี้แก้ไม่ได้')).toBeNull();
  });

  it('version 1 from before the versioning system shows that instead of a made-up date', async () => {
    const boot = version(1, baseConfig(), {
      created_by_name: null,
      effective_at: '2000-01-01T00:00:00.000Z',
      note: 'ย้ายจากค่าเดิม',
    });
    detail = detailOf({ live: boot, stats: { 1: {} } });
    history = { versions: [boot], has_more: false };
    view();
    const live = await screen.findByRole('region', { name: 'ใช้อยู่: ฉบับที่ 1' });
    expect(live.textContent).toContain('ค่าเดิมก่อนมีระบบฉบับ');
    expect(live.textContent).not.toContain('2543');
    const row = (await screen.findByText('ฉบับที่ 1', { selector: 'td *, td' })).closest('tr') as HTMLElement;
    expect(row.textContent).toContain('ค่าเดิมก่อนมีระบบฉบับ');
    expect(row.textContent).not.toContain('2543');
  });

  it('buttons lock while pending', async () => {
    detail = detailOf({ draft: draftOf(baseConfig()) });
    putReply = () => new Promise(() => undefined);
    view();
    const input = await screen.findByRole('textbox', { name: 'เวลา ง่าย ตีแมลงลงหม้อ' });
    fireEvent.change(input, { target: { value: '90' } });
    const save = screen.getByRole('button', { name: 'บันทึกร่าง' });
    fireEvent.click(save);
    await waitFor(() => expect((save as HTMLButtonElement).disabled).toBe(true));
    expect((screen.getByRole('button', { name: 'เผยแพร่ฉบับนี้' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'ทิ้งร่าง' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(save);
    expect(calls).toHaveLength(1);
  });
});
