// docs/03 §5 · team and school groups: the leader pays for the seats and gets a 6-character join code; members
// open /join?code=…, register without paying and land on the Tutorial. A full group refuses more players.
import { expect, type Page } from '@playwright/test';
import { db, resetPlayers } from './db';
import {
  chooseMode,
  fillRegister,
  newPhone,
  newPlayer,
  orderResponse,
  payOnMockGateway,
  texts,
  tutorialToMap,
  test,
} from './helpers';

const t = texts('th');

test.beforeEach(async () => {
  await resetPlayers();
});

/** the join code on PaySuccess (6 boxes read as one "รหัส XXXXXX" image) */
async function joinCodeOn(page: Page): Promise<string> {
  const img = page.getByRole('img', { name: /^รหัส [A-Z0-9]{6}$/ });
  await expect(img).toBeVisible();
  const code = (await img.getAttribute('aria-label'))!.replace('รหัส ', '');
  expect(code).toMatch(/^[A-Z0-9]{6}$/);
  return code;
}

/** a member opens the invite link and lands on Register with the group's name filled in */
async function openInvite(page: Page, code: string, groupName: string, kind: 'team' | 'school') {
  await page.goto(`/join?code=${code}&lang=th`);
  await expect(page.getByLabel(t('joingroup_team_code'))).toHaveValue(code);
  await expect(page.getByText(groupName, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: t('joingroup_join'), exact: true }).click();
  await expect(page).toHaveURL(/\/start\/register$/);
  const nameBox = page.getByLabel(t(kind === 'school' ? 'register_school_name' : 'register_team_name'), {
    exact: true,
  });
  await expect(nameBox).toHaveValue(groupName);
  await expect(nameBox).toHaveAttribute('readonly', '');
}

async function memberJoins(
  page: Page,
  code: string,
  groupName: string,
  nickname: string,
  kind: 'team' | 'school' = 'team',
) {
  await openInvite(page, code, groupName, kind);
  const orders = [] as string[];
  page.on('request', (r) => r.url().includes('/api/orders') && orders.push(r.url()));
  await fillRegister(page, { lang: 'th', nickname, phone: newPhone(), age: 'adult' });
  await expect(page).toHaveURL(/\/tutorial$/);
  expect(orders, 'members do not pay').toEqual([]);
}

async function leaderBuys(page: Page, kind: 'team' | 'school', seats: number, groupName: string, nickname: string) {
  await page.goto('/?lang=th');
  await page.getByRole('link', { name: t('main_play_now') }).click();
  await chooseMode(page, 'th', kind, 'medium', seats);
  const ordered = orderResponse(page);
  await fillRegister(page, { lang: 'th', nickname, phone: newPhone(), age: 'adult', groupName });
  await expect(page).toHaveURL(/\/start\/pay$/);
  const first = await ordered;
  expect(first.status(), await first.text()).toBe(201);
  return (await first.json()) as {
    order: { id: number; seats: number; amount: number; order_code: string };
    promptpay_qr: string;
  };
}

async function runsOfGroup(groupId: number) {
  const [rows] = await db().query<any[]>('SELECT r.user_id, r.status FROM runs r WHERE r.group_id = ?', [groupId]);
  return rows;
}

test('team of 4 · leader pays, 3 members join with the code, GroupHost shows 4 · a 5th is refused', async ({
  page,
  context,
  browser,
}, info) => {
  const team = 'ทีมใบไม้ซ่า';
  const body = await leaderBuys(page, 'team', 4, team, 'ฟ้าใส');
  expect(body.order).toMatchObject({ seats: 4, amount: 400 });
  await expect(page.getByText(t('payment_team_of_n', { count: 4 }))).toBeVisible();

  await payOnMockGateway(context, body.promptpay_qr);
  await expect(page).toHaveURL(/\/start\/pay\/success\?order=\d+$/, { timeout: 15_000 });
  await expect(page.getByRole('heading', { name: t('paysuccess_paid') })).toBeVisible();
  await expect(page.getByText(t('paysuccess_invite_friends_to_your_team'))).toBeVisible();
  const code = await joinCodeOn(page);
  const [[g]] = await db().query<any[]>(
    'SELECT id, seats, group_name, join_code FROM player_groups WHERE order_id = ?',
    [body.order.id],
  );
  expect(g).toMatchObject({ seats: 4, group_name: team, join_code: code });

  // a late player opens the invite while seats are still free (stays on Register while the others join)
  const late = await newPlayer(browser, info);
  await openInvite(late.page, code, team, 'team');

  const members = ['ต้นข้าว', 'มะปราง', 'ภูผา'];
  for (const [i, nick] of members.entries()) {
    const m = await newPlayer(browser, info);
    await memberJoins(m.page, code, team, nick);
    if (i === 0) await tutorialToMap(m.page, 'th'); // one member goes all the way to the map
    await m.context.close();
  }

  // GroupHost (the leader's view) lists all 4, no empty seat
  await page.goto(`/group/${g.id}`);
  await expect(page.getByRole('heading', { name: team })).toBeVisible();
  await expect(page.getByText(t('grouphost_leader_n', { name: 'ฟ้าใส' }), { exact: true })).toBeVisible();
  for (const nick of members) await expect(page.getByText(nick, { exact: true })).toBeVisible();
  await expect(page.getByText(t('grouphost_empty_seat'))).toHaveCount(0);
  await expect(page.getByText(`${code.slice(0, 3)} ${code.slice(3)}`, { exact: true })).toBeVisible();
  await expect(page.getByText('4/4', { exact: true })).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(4);
  expect(await runsOfGroup(g.id)).toHaveLength(4);

  // seats full: a 5th player who opens the code now gets the "code cannot be used" page
  const fifth = await newPlayer(browser, info);
  await fifth.page.goto(`/join?code=${code}&lang=th`);
  await expect(fifth.page).toHaveURL(/\/join\/invalid$/);
  await expect(fifth.page.getByRole('button', { name: t('joingroup_join'), exact: true })).toHaveCount(0);

  // …and the late player who got past the code check before the group filled is refused on Register
  const latePhone = newPhone();
  await fillRegister(late.page, { lang: 'th', nickname: 'มาช้า', phone: latePhone, age: 'adult' });
  await expect(late.page.getByRole('alert')).toHaveText(t('purchase_err_group_full'));
  await expect(late.page).not.toHaveURL(/\/tutorial$/);
  const [[lateUser]] = await db().query<any[]>('SELECT id FROM users WHERE phone = ?', [latePhone]);
  const [lateRuns] = await db().query<any[]>('SELECT id FROM runs WHERE user_id = ?', [lateUser?.id ?? 0]);
  expect(lateRuns).toEqual([]);
  expect(await runsOfGroup(g.id)).toHaveLength(4);
  const [[count]] = await db().query<any[]>('SELECT COUNT(*) AS n FROM group_members WHERE group_id = ?', [g.id]);
  expect(Number(count.n)).toBe(4);

  await late.context.close();
  await fifth.context.close();
});

test('school by invoice · 10 seats, invoice sent, the join code works right away', async ({ page, browser }, info) => {
  const school = 'โรงเรียนบ้านแม่ริม';
  await leaderBuys(page, 'school', 10, school, 'ครูสมศรี');
  await expect(page.getByText(t('payment_kind_school_n', { count: 10 }))).toBeVisible();

  await page.getByRole('radio', { name: t('payment_invoice'), exact: true }).click();
  await page.getByLabel(t('payment_inv_org')).fill(school);
  await page.getByLabel(t('payment_inv_tax')).fill('0994000123456');
  await page.getByLabel(t('payment_inv_email')).fill('teacher@example.ac.th');
  const ordered = orderResponse(page);
  await page.getByRole('button', { name: t('payment_paid'), exact: true }).click();
  const res = await ordered;
  expect(res.status(), await res.text()).toBe(201);
  const inv = (await res.json()).order;
  expect(inv).toMatchObject({ kind: 'school', method: 'invoice', status: 'invoiced', seats: 10, amount: 600 });

  await expect(page).toHaveURL(new RegExp(`/start/pay/success\\?order=${inv.id}$`));
  await expect(page.getByRole('heading', { name: t('paysuccess_invoiced') })).toBeVisible();
  const code = await joinCodeOn(page);
  const [[o]] = await db().query<any[]>('SELECT status, invoice FROM orders WHERE id = ?', [inv.id]);
  expect(o.status).toBe('invoiced');
  expect(typeof o.invoice === 'string' ? JSON.parse(o.invoice) : o.invoice).toMatchObject({
    org: school,
    tax_id: '0994000123456',
    email: 'teacher@example.ac.th',
    group_name: school,
  });

  const m = await newPlayer(browser, info);
  await memberJoins(m.page, code, school, 'นักเรียนหนึ่ง', 'school');
  await m.context.close();
  const [[g]] = await db().query<any[]>('SELECT id, kind, seats FROM player_groups WHERE join_code = ?', [code]);
  expect(g).toMatchObject({ kind: 'school', seats: 10 });
  expect(await runsOfGroup(g.id)).toHaveLength(2);
});
