// AdminSettings (docs/08, 04 ⚙): read every settings row, change several at once ("เผยแพร่การเปลี่ยนแปลง"), history.
// Staff read and change STAFF_KEYS only. A new value must fit the shape of its key — zod for the keys the game reads, and for any other key the
// shape of the stored value (same fields, same types) — so a typo can never stop the game from loading its settings.
// One transaction: settings rows + settings_history (old/new/who) + audit_log; then the settings cache is reloaded.
import { Router } from 'express';
import { z } from 'zod';
import type { AdminSettingMeta, AdminSettingsHistory, AdminSettingsResponse } from '@bcq/shared';
import { DUEL_TIERS, LANGS, TIERS } from '@bcq/shared';
import { exec, getPool, json, one, q, tx, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { AppError, ah, bad, forbidden, notFound } from '../../lib/errors';
import { parse } from '../../lib/http';
import { log } from '../../lib/log';
import { now } from '../../lib/time';
import { reloadSettings } from '../../settings';
import { isTester, staffSession } from '../admin/staff';
import { excerpts, onlyFields } from './history';
import { ADMIN_DEFAULTS, PAYMENT_DEFAULTS, iso } from './service';

export const settingsRouter = Router();

/** Keys with a form on the AdminSettings page (others: API only). */
export const PAGE_KEYS = [
  'prices',
  'languages',
  'gp_rate',
  'redeem',
  'gp_sources',
  'rank_prizes',
  'atk_table',
  'admin',
  'payment',
  'legal_docs',
  'receipt',
];

// ── shapes ──────────────────────────────────────────────────────────────────────────────────

const int = (min: number, max: number) => z.number().int().min(min).max(max);
const tenth = (min: number, max: number) =>
  z
    .number()
    .min(min)
    .max(max)
    .refine((n) => Math.abs(Math.round(n * 10) - n * 10) < 1e-6, { message: 'at most 1 decimal' });
const gpSource = (key: string) => (key.includes('_divisor') ? tenth(1, 1_000_000) : int(0, 1_000_000));
const baht = z
  .number()
  .min(0)
  .max(100_000)
  .refine((n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6, { message: 'at most 2 decimals' });
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const size = z
  .object({ min: int(1, 10_000), max: int(1, 10_000).nullable() })
  .strict()
  .refine((g) => g.max == null || g.max >= g.min, { message: 'max < min' });
const atkRow = z
  .array(int(1, 100_000))
  .length(7)
  .refine((a) => a.every((v, i) => i === 0 || v >= a[i - 1]), { message: 'ATK must not go down as the step goes up' });
const GP_KEYS = [
  'checkin',
  'play_divisor',
  'explore_divisor',
  'explore_cap',
  'quiz',
  'scan',
  'complete_bonus',
  'set_bonus',
  'perfect_bonus',
  'duel_win',
  'duel_daily_cap',
];
const numbersOf = (defaults: Record<string, number>) =>
  z.object(Object.fromEntries(Object.keys(defaults).map((k) => [k, z.number().min(0).max(1_000_000)]))).strict();

const ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d),
    { message: 'invalid date' },
  );
/** the texts migration 004 ships (docs/11 C9): a document still holding one cannot be marked final */
const LEGAL_PLACEHOLDER = /^\s*\[(ข้อความตัวอย่าง|Placeholder|占位文本)\]/;
const i18nText = (max: number) =>
  z
    .object({
      th: z.string().trim().min(1).max(max),
      en: z.string().trim().max(max).optional(),
      zh: z.string().trim().max(max).optional(),
    })
    .strict();
const legalDoc = z
  .object({
    version: z.string().trim().min(1).max(40),
    effective_date: ymd,
    placeholder: z.boolean().optional(),
    title: i18nText(160),
    body: i18nText(60_000),
  })
  .strict()
  .refine((d) => d.placeholder !== false || !Object.values(d.body).some((t) => t && LEGAL_PLACEHOLDER.test(t)), {
    message: 'the text is still the placeholder: keep placeholder = true until the legal team text is in',
    path: ['placeholder'],
  });

const SCHEMAS: Record<string, z.ZodType> = {
  // Legal page / "อ่านฉบับเต็ม" (migration 004, docs/11 C9)
  legal_docs: z.object({ terms: legalDoc, privacy: legalDoc }).strict(),
  // receipt PDF issuer + VAT (migration 004, docs/11 C2); a tax invoice (VAT registered) needs the 13-digit tax id
  receipt: z
    .object({
      issuer_name: z.string().trim().min(1).max(200),
      issuer_address: z.string().trim().max(500),
      issuer_tax_id: z.union([z.literal(''), z.string().regex(/^\d{13}$/)]),
      vat_registered: z.boolean(),
      vat_rate_pct: z.number().min(0).max(30),
      footer_note: z.string().trim().max(300),
      placeholder: z.boolean().optional(),
    })
    .strict()
    .refine((r) => !r.vat_registered || r.issuer_tax_id !== '', {
      message: 'a VAT registered issuer needs its tax id',
      path: ['issuer_tax_id'],
    }),
  prices: z.object({ solo_adult: baht, solo_child: baht, team: baht, school: baht }).strict(),
  group_sizes: z.object({ team: size, school: size }).strict(),
  gp_rate: z.object({ gp: int(1, 1_000_000), baht: z.number().positive().max(10_000) }).strict(),
  redeem: z
    .object({
      min_gp: int(1, 1_000_000),
      step_gp: int(1, 1_000_000),
      max_bill_pct: z.number().min(1).max(100),
      token_minutes: int(1, 60),
    })
    .strict()
    .refine((r) => r.min_gp % r.step_gp === 0, {
      message: 'แลกขั้นต่ำต้องเป็นจำนวนเท่าของ "แลกส่วนลดทีละ" เช่น 500 กับ 100',
      path: ['min_gp'],
    }),
  gp_sources: z
    .record(z.string().regex(/^[a-z_]{1,40}$/), z.number())
    .superRefine((g, ctx) => {
      for (const [key, n] of Object.entries(g))
        for (const issue of gpSource(key).safeParse(n).error?.issues ?? [])
          ctx.addIssue({ code: 'custom', path: [key], message: issue.message });
    })
    .refine((g) => GP_KEYS.every((k) => k in g), { message: `required: ${GP_KEYS.join(', ')}` }),
  languages: z
    .object({
      enabled: z.array(z.enum(LANGS)).min(1),
      default: z.enum(LANGS),
      fallback: z.enum(LANGS),
      auto_detect: z.boolean().optional(),
    })
    .strict()
    .refine((l) => l.enabled.includes('th'), { message: 'Thai cannot be turned off' })
    .refine((l) => new Set(l.enabled).size === l.enabled.length, { message: 'duplicate language' })
    .refine((l) => l.enabled.includes(l.default) && l.enabled.includes(l.fallback), {
      message: 'default and fallback must be enabled',
    }),
  rank_prizes: z
    .array(
      z
        .object({
          board: z.enum(['daily', 'season', 'alltime']),
          ranks: z
            .string()
            .trim()
            .regex(/^\d{1,4}(\s*[-–]\s*\d{1,4})?$/),
          gp: int(0, 1_000_000),
          item: z.string().trim().max(120).optional(),
          stock: int(0, 1_000_000).nullable().optional(),
        })
        .strict(),
    )
    .max(50),
  atk_table: z.object({ steps: z.array(z.string()).length(7), easy: atkRow, medium: atkRow, hard: atkRow }).strict(),
  step_to_tier: z
    .object(
      Object.fromEntries(TIERS.filter((t) => t !== 'heritage').map((t) => [t, z.tuple([int(0, 10), int(0, 10)])])),
    )
    .strict()
    .refine(
      (m) => {
        const r = Object.values(m as Record<string, [number, number]>).sort((a, b) => a[0] - b[0]);
        return (
          r[0][0] === 0 &&
          r.at(-1)![1] === 10 &&
          r.every((x, i) => x[0] <= x[1] && (i === 0 || x[0] === r[i - 1][1] + 1))
        );
      },
      { message: 'tiers must cover steps 0–10 without gaps or overlaps' },
    ),
  park_hours: z
    .object({ open: hhmm, close: hhmm, always_open: z.boolean().optional() })
    .strict()
    .refine((p) => p.open < p.close, { message: 'open must be before close' }),
  qr_rotate_time: hhmm,
  timezone: z.string().refine(
    (t) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: t });
        return true;
      } catch {
        return false;
      }
    },
    { message: 'unknown time zone' },
  ),
  duel_tiers: z
    .object({
      wins: z
        .array(int(1, 1_000_000))
        .length(DUEL_TIERS.length)
        .refine((w) => w.every((n, i) => i === 0 || n > w[i - 1]), {
          message: 'each tier needs more wins than the one before',
        }),
    })
    .strict(),
  discount: z.object({ enabled: z.boolean() }).strict(),
  tree_exchange: z
    .object({
      enabled: z.boolean(),
      start_date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .nullable(),
      total: int(1, 1_000_000),
      first_day: int(0, 1_000_000),
      per_day: int(0, 1_000_000),
      start_price: int(1, 1_000_000),
      min_price: int(1, 1_000_000),
      max_price: int(1, 1_000_000),
      step_percent: int(1, 100),
      per_phone_per_day: int(1, 1000),
      pickup: z
        .object({ th: z.string().trim().max(120), en: z.string().trim().max(120), zh: z.string().trim().max(120) })
        .strict(),
      qr_minutes: int(1, 1440),
      open_claim: z.boolean(),
    })
    .strict()
    .refine((t) => t.min_price <= t.max_price, { message: 'min_price must not exceed max_price', path: ['min_price'] }),
  replays_per_day: int(1, 20),
  checkin_token_minutes: int(5, 240),
  explore_radius_m: int(5, 1000),
  max_players_per_phone: int(1, 50),
  admin: numbersOf(ADMIN_DEFAULTS as unknown as Record<string, number>),
  payment: numbersOf(PAYMENT_DEFAULTS as unknown as Record<string, number>).extend({
    free_play: z.boolean().optional(),
  }),
};

type Issue = { path: (string | number)[]; message: string };

/** Same JSON shape as the stored value: same type; objects keep every field (new fields only scalars); arrays keep their element type. */
export function shapeIssues(old: unknown, val: unknown, path: (string | number)[] = []): Issue[] {
  const kind = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
  const ko = kind(old);
  const kv = kind(val);
  if (ko === 'null') return kv === 'object' || kv === 'array' ? [{ path, message: 'expected a plain value' }] : [];
  if (ko === 'number') {
    if (kv === 'null' && path.length > 0) return [];
    return kv === 'number' && Number.isFinite(val as number) ? [] : [{ path, message: 'expected a number' }];
  }
  if (ko !== kv) return [{ path, message: `expected ${ko}` }];
  if (ko === 'array') {
    const o = old as unknown[];
    const v = val as unknown[];
    if (v.length > 500) return [{ path, message: 'too many items' }];
    const model = o[0];
    if (model === undefined) return [];
    return v.flatMap((x, i) => shapeIssues(model, x, [...path, i]));
  }
  if (ko === 'object') {
    const o = old as Record<string, unknown>;
    const v = val as Record<string, unknown>;
    const out: Issue[] = [];
    for (const k of Object.keys(o)) {
      if (!(k in v)) out.push({ path: [...path, k], message: 'missing' });
      else out.push(...shapeIssues(o[k], v[k], [...path, k]));
    }
    for (const k of Object.keys(v)) {
      if (k in o) continue;
      const t = kind(v[k]);
      if (!['number', 'string', 'boolean', 'null'].includes(t))
        out.push({ path: [...path, k], message: 'new fields must be plain values' });
    }
    return out;
  }
  if (ko === 'string' && (val as string).length > 20_000) return [{ path, message: 'too long' }];
  return [];
}

export function validateSetting(key: string, old: unknown, val: unknown): Issue[] {
  if (val === undefined) return [{ path: [], message: 'value required' }];
  const schema = SCHEMAS[key];
  if (schema) {
    const r = schema.safeParse(val);
    if (!r.success) return r.error.issues.map((i) => ({ path: i.path as (string | number)[], message: i.message }));
    if (
      key === 'atk_table' &&
      old &&
      JSON.stringify((old as { steps: string[] }).steps) !== JSON.stringify((val as { steps: string[] }).steps)
    )
      return [{ path: ['steps'], message: 'step labels cannot change' }];
    return [];
  }
  return shapeIssues(old, val);
}

/** JSON with sorted object keys (MySQL 8 reorders the keys of a stored JSON value). */
function canonical(v: unknown): string {
  return JSON.stringify(v, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, (x as Record<string, unknown>)[k]]),
        )
      : x,
  );
}

// ── routes ──────────────────────────────────────────────────────────────────────────────────

const STAFF_KEYS = ['languages', 'legal_docs', 'receipt', 'rank_prizes', 'admin'];
const STAFF_ALERT_FIELDS = ['busy_players', 'camera_issue_pct', 'camera_issue_min_plays'];

function onlyAlertsDiffer(old: unknown, val: unknown): boolean {
  const rest = (v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? canonical(Object.fromEntries(Object.entries(v).filter(([k]) => !STAFF_ALERT_FIELDS.includes(k))))
      : null;
  const before = rest(old);
  return before !== null && before === rest(val);
}

async function settingsResponse(db: Db, tester: boolean): Promise<AdminSettingsResponse> {
  const rows = await q<{
    setting_key: string;
    setting_value: unknown;
    note: string | null;
    updated_at: Date;
    staff: string | null;
  }>(
    db,
    `SELECT s.setting_key, s.setting_value, s.note, s.updated_at, st.display_name AS staff
       FROM settings s LEFT JOIN staff_users st ON st.id = s.updated_by ORDER BY s.setting_key`,
  );
  const values: Record<string, unknown> = {};
  const meta: AdminSettingMeta[] = [];
  for (const r of rows) {
    if (!tester && !STAFF_KEYS.includes(r.setting_key)) continue;
    values[r.setting_key] = json(r.setting_value, null);
    meta.push({
      key: r.setting_key,
      note: r.note,
      updated_at: iso(r.updated_at)!,
      updated_by: r.staff ?? null,
      editable: PAGE_KEYS.includes(r.setting_key),
    });
  }
  return { values, meta };
}

settingsRouter.get(
  '/admin/settings',
  ...staffSession(),
  ah(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await settingsResponse(getPool(), isTester(req)));
  }),
);

const updateBody = z
  .object({
    changes: z
      .record(z.string().min(1).max(80), z.unknown())
      .refine((c) => Object.keys(c).length > 0 && Object.keys(c).length <= 30, { message: '1–30 keys' }),
    note: z.string().trim().max(255).optional(),
  })
  .strict();

settingsRouter.put(
  '/admin/settings',
  ...staffSession(),
  ah(async (req, res) => {
    const body = parse(updateBody, req.body);
    const tester = isTester(req);
    if (!tester && Object.keys(body.changes).some((k) => !STAFF_KEYS.includes(k))) throw forbidden('ADMIN_ONLY');
    if ('difficulty' in body.changes || 'step_rules' in body.changes) {
      throw bad('SETTINGS_KEY_MOVED', 'Difficulty and step rules are now changed on each station config page');
    }
    const staffId = req.staff!.sub;
    const changed = await tx(async (conn) => {
      const keys = Object.keys(body.changes);
      const rows = await q<{ setting_key: string; setting_value: unknown }>(
        conn,
        'SELECT setting_key, setting_value FROM settings WHERE setting_key IN (?) FOR UPDATE',
        [keys],
      );
      const old = new Map(rows.map((r) => [r.setting_key, json(r.setting_value, null)]));
      for (const k of keys) if (!old.has(k)) throw notFound('SETTING_NOT_FOUND', `no setting ${k}`);
      if (!tester && 'admin' in body.changes && !onlyAlertsDiffer(old.get('admin'), body.changes.admin))
        throw forbidden('ADMIN_ONLY');
      for (const k of keys) {
        const issues = validateSetting(k, old.get(k), body.changes[k]);
        if (issues.length)
          throw new AppError('SETTINGS_INVALID', 400, `invalid value for ${k}`, {
            key: k,
            issues: issues.slice(0, 20),
          });
      }
      const at = now();
      const done: string[] = [];
      for (const k of keys) {
        const before = JSON.stringify(old.get(k));
        const after = JSON.stringify(body.changes[k]);
        if (canonical(old.get(k)) === canonical(body.changes[k])) continue;
        await exec(
          conn,
          'UPDATE settings SET setting_value = ?, updated_by = ?, updated_at = ? WHERE setting_key = ?',
          [after, staffId, at, k],
        );
        await exec(
          conn,
          'INSERT INTO settings_history (setting_key, old_value, new_value, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)',
          [k, before, after, staffId, at],
        );
        await audit(conn, {
          actorType: 'staff',
          actorId: staffId,
          action: 'settings_update',
          target: `setting:${k}`,
          payload: { old: old.get(k), new: body.changes[k], note: body.note ?? null },
        });
        done.push(k);
      }
      return done;
    });
    if (changed.length) {
      try {
        await reloadSettings();
      } catch (err) {
        // validated above, so this means the table itself is broken; the next settings() call loads again
        log.error({ err, keys: changed }, 'settings reload after an admin edit failed');
      }
    }
    res.json(await settingsResponse(getPool(), tester));
  }),
);

const NO_ALERT_CHANGED = `(h.setting_key = 'admin' AND ${STAFF_ALERT_FIELDS.map(
  (k) => `JSON_EXTRACT(h.old_value, '$.${k}') <=> JSON_EXTRACT(h.new_value, '$.${k}')`,
).join(' AND ')})`;

const historyQuery = z.object({
  key: z.string().min(1).max(80).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  per_page: z.coerce.number().int().min(1).max(200).default(50),
});

settingsRouter.get(
  '/admin/settings/history',
  ...staffSession(),
  ah(async (req, res) => {
    const hq = parse(historyQuery, req.query);
    const db = getPool();
    const tester = isTester(req);
    if (!tester && hq.key && !STAFF_KEYS.includes(hq.key)) throw forbidden('ADMIN_ONLY');
    const keys = hq.key ? [hq.key] : tester ? null : STAFF_KEYS;
    const where = [keys ? 'h.setting_key IN (?)' : '1 = 1', ...(tester ? [] : [`NOT ${NO_ALERT_CHANGED}`])].join(
      ' AND ',
    );
    const params = keys ? [keys] : [];
    const shown = (key: string, value: unknown) =>
      !tester && key === 'admin' ? onlyFields(json(value, null), STAFF_ALERT_FIELDS) : json(value, null);
    const rows = await q<{
      id: number;
      setting_key: string;
      old_value: unknown;
      new_value: unknown;
      staff: string | null;
      updated_by: number | null;
      updated_at: Date;
    }>(
      db,
      `SELECT h.id, h.setting_key, h.old_value, h.new_value, h.updated_by, st.display_name AS staff, h.updated_at
         FROM settings_history h LEFT JOIN staff_users st ON st.id = h.updated_by
        WHERE ${where} ORDER BY h.updated_at DESC, h.id DESC LIMIT ? OFFSET ?`,
      [...params, hq.per_page, (hq.page - 1) * hq.per_page],
    );
    const total = await one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM settings_history h WHERE ${where}`, params);
    const out: AdminSettingsHistory = {
      rows: rows.map((r) => {
        const [old_value, new_value] = excerpts(shown(r.setting_key, r.old_value), shown(r.setting_key, r.new_value));
        return {
          id: Number(r.id),
          key: r.setting_key,
          old_value,
          new_value,
          updated_by: r.staff ?? null,
          updated_at: iso(r.updated_at)!,
        };
      }),
      page: hq.page,
      per_page: hq.per_page,
      total: Number(total?.n ?? 0),
    };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);
