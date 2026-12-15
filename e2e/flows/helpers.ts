// Shared steps of the player-flow tests: texts from the real locale files (so the same steps run in th / en / zh),
// the Register form with a real OTP (mock SMS returns dev_code), the mock payment gateway, and API seeding.
import { readFileSync } from 'node:fs';
import {
  expect,
  test as base,
  request as pwRequest,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '@playwright/test';

export type Lang = 'th' | 'en' | 'zh';
type Dict = Record<string, string>;

const dicts: Partial<Record<Lang, Dict>> = {};
function dict(lang: Lang): Dict {
  return (dicts[lang] ??= JSON.parse(
    readFileSync(new URL(`../../frontend/public/locales/${lang}.json`, import.meta.url), 'utf8'),
  ));
}

/** t(key, vars) in one language, same {{var}} interpolation as i18next */
export function texts(lang: Lang) {
  const d = dict(lang);
  return (key: string, vars: Record<string, string | number> = {}) => {
    const s = d[key];
    if (s == null) throw new Error(`missing ${lang} text: ${key}`);
    return s.replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? ''));
  };
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** accessible name that starts with the text (labels that also hold a link, e.g. "ยอมรับ ข้อตกลง") */
export const startsWith = (s: string) => new RegExp(`^${esc(s)}`);
export const exactly = (s: string) => new RegExp(`^\\s*${esc(s)}\\s*$`);

/** a fresh, unique Thai mobile number per call (tests reset the database, numbers just must not collide in a run) */
let phoneSeq = 0;
export function newPhone() {
  phoneSeq += 1;
  const tail = String((Date.now() % 1_000_000) * 10 + (phoneSeq % 10))
    .slice(-7)
    .padStart(7, '0');
  return `081${tail}`;
}

// ── problems the UI hides: uncaught page errors and API 5xx answers fail the test ──────────────
const problems: string[] = [];
export function guard(page: Page) {
  page.on('pageerror', (e) => problems.push(`page error on ${page.url()}: ${e.message}`));
  page.on('response', (r) => {
    if (r.url().includes('/api/') && r.status() >= 500)
      problems.push(`${r.status()} ${r.request().method()} ${r.url()}`);
  });
}

/** Playwright test whose pages (the default one and newPlayer ones) are guarded */
export const test = base.extend<{ guarded: void }>({
  guarded: [
    async ({ page }, use) => {
      problems.length = 0;
      guard(page);
      await use();
      expect(problems, 'page errors / API 5xx during the test').toEqual([]);
    },
    { auto: true },
  ],
});

/** a browser context with the project's settings (baseURL, phone viewport, Thai locale, Bangkok time) */
export async function newPlayer(browser: Browser, info: TestInfo): Promise<{ context: BrowserContext; page: Page }> {
  const u = info.project.use;
  const context = await browser.newContext({
    baseURL: u.baseURL,
    viewport: u.viewport ?? undefined,
    deviceScaleFactor: u.deviceScaleFactor,
    locale: u.locale,
    timezoneId: u.timezoneId,
    reducedMotion: u.reducedMotion,
  });
  const page = await context.newPage();
  guard(page);
  return { context, page };
}

export interface RegisterOpts {
  lang: Lang;
  nickname: string;
  phone: string;
  age: 'adult' | 'under15';
  /** team / school buyer: the name field (members see it read-only) */
  groupName?: string;
  /** tick the parent consent (only shown for under 15) */
  parentConsent?: boolean;
  /** stop before pressing Next */
  noSubmit?: boolean;
  /** the phone already has players: pick one by name (signs in, leaves Register) or make a new one */
  existing?: string | { create: true };
}

/** Fill the Register page (/start/register): names, phone, real OTP, age, consents, then Next. */
export async function fillRegister(page: Page, o: RegisterOpts) {
  const t = texts(o.lang);
  await expect(page).toHaveURL(/\/start\/register/);
  await expect(page.getByRole('heading', { name: t('register_sign_up') })).toBeVisible();
  await page.getByLabel(t('register_game_name'), { exact: true }).fill(o.nickname);
  if (o.groupName != null) {
    const kindKey = (await page.getByLabel(t('register_school_name'), { exact: true }).count())
      ? 'register_school_name'
      : 'register_team_name';
    await page.getByLabel(t(kindKey), { exact: true }).fill(o.groupName);
  }
  await page.getByLabel(t('common_phone'), { exact: true }).fill(o.phone);
  const verifying = page.waitForResponse((r) => r.url().includes('/api/auth/verify') && r.request().method() === 'POST');
  const code = await sendOtp(page, t('register_send_otp'));
  const first = page.getByLabel(`${t('register_otp_digit')} 1`, { exact: true });
  if ((await first.count()) && (await first.inputValue()) === '') await first.fill(code);
  await verifying;
  await expect(page.getByTestId('register-phone-verified')).toBeVisible();
  const dialog = page.getByTestId('existing-accounts');
  if (await dialog.count()) {
    if (o.existing === undefined) throw new Error(`phone ${o.phone} already has players: pass "existing"`);
    if (typeof o.existing === 'string') {
      await dialog.getByTestId('player-choice').filter({ hasText: o.existing }).click();
      return;
    }
    await dialog.getByTestId('existing-create').click();
    await expect(dialog).toHaveCount(0);
  }
  await page
    .getByRole('radio', { name: t(o.age === 'adult' ? 'register_15_or_older' : 'register_under_15'), exact: true })
    .click();
  await page.getByRole('checkbox', { name: startsWith(t('register_i_agree')) }).check();
  await page.getByRole('checkbox', { name: startsWith(t('register_consent')) }).check();
  if (o.parentConsent) await page.getByRole('checkbox', { name: t('register_parent_consent'), exact: true }).check();
  if (!o.noSubmit) await nextButton(page, o.lang).click();
}

export const nextButton = (page: Page, lang: Lang) =>
  page.getByRole('button', { name: texts(lang)('common_next'), exact: true });

/** press "send OTP" and read the mock SMS code from the API answer */
export async function sendOtp(page: Page, buttonName: string): Promise<string> {
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/auth/otp') && r.request().method() === 'POST'),
    page.getByRole('button', { name: buttonName, exact: true }).click(),
  ]);
  expect(res.status(), await res.text()).toBe(200);
  const body = await res.json();
  expect(body.dev_code, 'mock SMS returns dev_code').toMatch(/^\d{6}$/);
  return body.dev_code as string;
}

/** Mode page: pick difficulty, type and seats, then Next → Register */
export async function chooseMode(
  page: Page,
  lang: Lang,
  kind: 'solo' | 'team' | 'school',
  mode: 'easy' | 'medium' | 'hard',
  seats?: number,
) {
  const t = texts(lang);
  await expect(page).toHaveURL(/\/start\/mode/);
  const level = page
    .getByRole('region', { name: t('mode_difficulty') })
    .getByRole('button', { name: new RegExp(esc(t(`common_${mode}`))) });
  await level.click();
  await expect(level).toHaveAttribute('aria-pressed', 'true');
  const type = page
    .getByRole('region', { name: t('mode_player_type') })
    .getByRole('button', { name: startsWith(t(`common_${kind}`)) });
  await type.click();
  await expect(type).toHaveAttribute('aria-pressed', 'true');
  const people = page.getByRole('textbox', { name: t('mode_people'), exact: true });
  if (kind === 'solo') await expect(people).toHaveCount(0);
  else if (seats != null) {
    await people.fill(String(seats));
    await people.blur();
    await expect(people).toHaveValue(String(seats));
  }
  await nextButton(page, lang).click();
}

/** waits for POST /orders (made by the Payment page) and returns its JSON */
export const orderResponse = (page: Page) =>
  page.waitForResponse((r) => /\/api\/orders$/.test(new URL(r.url()).pathname) && r.request().method() === 'POST');

/** pay a PromptPay order on the mock gateway page (what the bank app would do), in a second tab */
export async function payOnMockGateway(context: BrowserContext, promptpayQr: string) {
  const u = new URL(promptpayQr);
  const gw = await context.newPage();
  await gw.goto(u.pathname); // through the web origin (Vite proxies /api)
  await gw.getByRole('button', { name: 'จ่ายสำเร็จ' }).click();
  await gw.waitForLoadState('load');
  await gw.close();
}

/** PaySuccess → Tutorial → Permissions → /map (download popup) */
export async function startToMap(page: Page, lang: Lang) {
  const t = texts(lang);
  await page.getByRole('button', { name: t('paysuccess_let_s_start'), exact: true }).click();
  await tutorialToMap(page, lang);
}

/** Tutorial (all slides) → Permissions (no permission given) → /map, the download popup closes by itself */
export async function tutorialToMap(page: Page, lang: Lang) {
  const t = texts(lang);
  await expect(page).toHaveURL(/\/tutorial$/);
  const next = page.getByRole('button', { name: t('common_next'), exact: true });
  const go = page.getByRole('link', { name: t('tutorial_let_s_go'), exact: true });
  for (let i = 0; i < 6 && !(await go.isVisible()); i++) await next.click();
  await go.click();
  await expect(page).toHaveURL(/\/permissions$/);
  await expect(page.getByRole('heading', { name: t('permissions_get_ready') })).toBeVisible();
  await expect(page.getByRole('button', { name: t('permissions_accept_all'), exact: true })).toBeVisible();
  await page.getByRole('link', { name: t('permissions_to_the_map'), exact: true }).click();
  await expect(page).toHaveURL(/\/map$/);
  await closePreload(page, lang, true);
}

/** The map's download popup (first visit of an app version): it closes by itself when done; "ทีหลัง" closes it early.
 *  `expectIt`: fail when it never showed (a fresh browser must see it once). */
export async function closePreload(page: Page, lang: Lang, expectIt = false) {
  const t = texts(lang);
  const dialog = page.getByRole('dialog', { name: t('preload_title') });
  if (expectIt) await expect(dialog).toBeVisible();
  else if (!(await dialog.isVisible())) return closeMapTour(page, lang);
  await expect(dialog)
    .toBeHidden({ timeout: 20_000 })
    .catch(() => dialog.getByRole('button', { name: t('preload_later'), exact: true }).click());
  await expect(dialog).toBeHidden();
  await closeMapTour(page, lang);
}

/** The map's first-visit guide tour (opens once the download popup is gone): "ข้าม" closes it for this browser. */
export async function closeMapTour(page: Page, lang: Lang) {
  const tour = page.getByTestId('tour-popover');
  const shown = await tour.waitFor({ timeout: 1500 }).then(() => true, () => false);
  if (!shown) return;
  await tour.getByRole('button', { name: texts(lang)('tour_skip'), exact: true }).click();
  await expect(tour).toBeHidden();
}

// ── API seeding (players made without the UI) ───────────────────────────────────────────────
export async function apiPlayer(
  baseURL: string,
  phone: string,
  nickname: string,
  age: 'adult' | 'under15' = 'adult',
): Promise<APIRequestContext> {
  const api = await pwRequest.newContext({ baseURL });
  const otp = await api.post('/api/auth/otp', { data: { phone } });
  expect(otp.ok(), await otp.text()).toBe(true);
  const { dev_code } = await otp.json();
  const v = await api.post('/api/auth/verify', { data: { phone, code: dev_code, intent: 'register' } });
  expect(v.ok(), await v.text()).toBe(true);
  const u = await api.post('/api/users', {
    data: { nickname, age_group: age, guardian_consent: age === 'under15', consent: true, locale: 'th' },
  });
  expect(u.ok(), await u.text()).toBe(true);
  return api;
}

/** buy + pay a solo run for a signed-in API player */
export async function apiBuySolo(api: APIRequestContext) {
  const r = await api.post('/api/orders', { data: { kind: 'solo', mode: 'easy', seats: 1, method: 'promptpay' } });
  expect(r.status(), await r.text()).toBe(201);
  const { order } = await r.json();
  const w = await api.post('/api/webhooks/payment', {
    data: { provider: 'mock', order_code: order.order_code, status: 'paid' },
  });
  expect(w.ok(), await w.text()).toBe(true);
  return order;
}
