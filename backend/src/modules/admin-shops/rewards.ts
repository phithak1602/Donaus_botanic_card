// Reward items bought with GP (rewards table; docs/08 AdminSettings "ของรางวัลแลกด้วย GP (ราคา สต็อก เปิดแลก)"),
// managed from AdminShops: list, create, change and picture for all staff.
// stock null = unlimited. Pictures go to UPLOAD_DIR/rewards/ and are served under UPLOAD_PUBLIC_URL (app.ts).
import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { randomBytes } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { z } from 'zod';
import type { AdminBillDiscount, AdminRewardRow, RewardKind } from '@bcq/shared';
import { REWARD_KINDS, discountOn } from '@bcq/shared';
import { config } from '../../config';
import { exec, getPool, json, one, q, tx, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { ah, AppError, bad, conflict, notFound } from '../../lib/errors';
import { idParam, parse } from '../../lib/http';
import { log } from '../../lib/log';
import { now } from '../../lib/time';
import { reloadSettings, settings } from '../../settings';
import { staffSession } from '../admin/staff';
import { removeWallpaper, saveWallpaper, wallpaperInUse } from '../redemptions/wallpaperFiles';
import { loadSharp } from '../share/render';

export const adminRewardsRouter = Router();

interface RewardDbRow {
  id: number;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
  cost_gp: number;
  stock: number | null;
  kind: RewardKind | null;
  image_url: string | null;
  file_url: string | null;
  active: number;
  sort_order: number;
  redeemed: number | null;
}

const rewardSql = (where: string) => `SELECT w.id, w.name_th, w.name_en, w.name_zh, w.cost_gp, w.stock, w.kind,
    w.image_url, w.file_url, w.active, w.sort_order, d.n AS redeemed
  FROM rewards w
  LEFT JOIN (SELECT reward_id, COUNT(*) AS n FROM redemptions
              WHERE status = 'redeemed' AND reward_id IS NOT NULL GROUP BY reward_id) d ON d.reward_id = w.id
  WHERE w.deleted_at IS NULL ${where}`;

const toRow = (r: RewardDbRow): AdminRewardRow => ({
  id: Number(r.id),
  name_th: r.name_th,
  name_en: r.name_en,
  name_zh: r.name_zh,
  cost_gp: Number(r.cost_gp),
  stock: r.stock == null ? null : Number(r.stock),
  kind: r.kind ?? null,
  image: r.image_url ?? null,
  has_file: r.file_url != null,
  active: !!Number(r.active),
  sort_order: Number(r.sort_order),
  redeemed: Number(r.redeemed ?? 0),
});

async function rewardRow(db: Db, id: number): Promise<AdminRewardRow> {
  const r = await one<RewardDbRow>(db, rewardSql('AND w.id = ?'), [id]);
  if (!r) throw notFound('REWARD_NOT_FOUND');
  return toRow(r);
}

adminRewardsRouter.get(
  '/admin/rewards',
  ...staffSession(),
  ah(async (_req, res) => {
    const rows = await q<RewardDbRow>(
      getPool(),
      rewardSql("AND (w.kind IS NULL OR w.kind <> 'tree') ORDER BY w.sort_order, w.id LIMIT 200"),
    );
    res.set('Cache-Control', 'no-store');
    res.json(rows.map(toRow));
  }),
);

adminRewardsRouter.get(
  '/admin/bill-discount',
  ...staffSession(),
  ah(async (_req, res) => {
    const out: AdminBillDiscount = { enabled: discountOn(await settings()) };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);

const billDiscountBody = z.object({ enabled: z.boolean() }).strict();

adminRewardsRouter.put(
  '/admin/bill-discount',
  ...staffSession(),
  ah(async (req, res) => {
    const { enabled } = parse(billDiscountBody, req.body);
    const staffId = req.staff!.sub;
    await tx(async (conn) => {
      const row = await one<{ setting_value: unknown }>(
        conn,
        "SELECT setting_value FROM settings WHERE setting_key = 'discount' FOR UPDATE",
      );
      const before = discountOn({ discount: row ? json(row.setting_value, { enabled: true }) : undefined });
      if (before === enabled) return;
      const at = now();
      const value = JSON.stringify({ enabled });
      await exec(
        conn,
        `INSERT INTO settings (setting_key, setting_value, note, updated_by, updated_at) VALUES ('discount', ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE setting_value = ?, updated_by = ?, updated_at = ?`,
        [value, 'เปิดให้ผู้เล่นใช้ GP ลดค่าบิลที่ร้านค้า', staffId, at, value, staffId, at],
      );
      await exec(
        conn,
        'INSERT INTO settings_history (setting_key, old_value, new_value, updated_by, updated_at) VALUES (?, ?, ?, ?, ?)',
        ['discount', JSON.stringify({ enabled: before }), value, staffId, at],
      );
      await audit(conn, {
        actorType: 'staff',
        actorId: staffId,
        action: 'bill_discount_update',
        target: 'setting:discount',
        payload: { before, after: enabled },
      });
    });
    const out: AdminBillDiscount = { enabled: discountOn(await reloadSettings()) };
    res.json(out);
  }),
);

const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v === '' ? null : v));

const fields = {
  name_th: z.string().trim().min(1).max(160),
  name_en: optText(160),
  name_zh: optText(160),
  cost_gp: z.number().int().min(1).max(1_000_000),
  stock: z.number().int().min(0).max(1_000_000).nullable(),
  kind: z.enum(REWARD_KINDS.filter((k) => k !== 'tree') as [RewardKind, ...RewardKind[]]).nullable(),
  active: z.boolean(),
  sort_order: z.number().int().min(-32768).max(32767),
};
const createBody = z
  .object({
    ...fields,
    stock: fields.stock.optional(),
    kind: fields.kind.optional(),
    active: fields.active.optional(),
    sort_order: fields.sort_order.optional(),
  })
  .strict();
const patchBody = z
  .object(fields)
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, { message: 'nothing to change' });

const PATCH_COLS = ['name_th', 'name_en', 'name_zh', 'cost_gp', 'stock', 'kind', 'active', 'sort_order'] as const;

adminRewardsRouter.post(
  '/admin/rewards',
  ...staffSession(),
  ah(async (req, res) => {
    const b = parse(createBody, req.body);
    const active = b.active ?? b.kind !== 'wallpaper';
    if (active && b.kind === 'wallpaper') throw conflict('REWARD_FILE_MISSING');
    const id = await tx(async (conn) => {
      const order =
        b.sort_order ??
        Number((await one<{ m: number | null }>(conn, 'SELECT MAX(sort_order) AS m FROM rewards'))?.m ?? 0) + 1;
      const r = await exec(
        conn,
        `INSERT INTO rewards (name_th, name_en, name_zh, cost_gp, stock, kind, active, sort_order, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          b.name_th,
          b.name_en ?? null,
          b.name_zh ?? null,
          b.cost_gp,
          b.stock ?? null,
          b.kind ?? null,
          active ? 1 : 0,
          order,
          now(),
        ],
      );
      const newId = Number(r.insertId);
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'reward_create',
        target: `reward:${newId}`,
        payload: { ...b, active, sort_order: order },
      });
      return newId;
    });
    res.status(201).json(await rewardRow(getPool(), id));
  }),
);

adminRewardsRouter.patch(
  '/admin/rewards/:id',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const b = parse(patchBody, req.body);
    await tx(async (conn) => {
      const before = await one<Record<string, unknown>>(
        conn,
        `SELECT id, file_url, ${PATCH_COLS.join(', ')} FROM rewards WHERE id = ? AND deleted_at IS NULL FOR UPDATE`,
        [id],
      );
      if (!before) throw notFound('REWARD_NOT_FOUND');
      if (before.kind === 'tree' && 'kind' in b) throw conflict('TREE_REWARD_FIXED');
      const kind = 'kind' in b ? b.kind : before.kind;
      const active = b.active ?? !!Number(before.active);
      const switchedOn = b.active === true || kind !== before.kind;
      if (active && switchedOn && kind === 'wallpaper' && before.file_url == null)
        throw conflict('REWARD_FILE_MISSING');
      const keys = PATCH_COLS.filter((k) => k in b);
      const vals = keys.map((k) => {
        const v = b[k];
        return typeof v === 'boolean' ? (v ? 1 : 0) : (v ?? null);
      });
      await exec(conn, `UPDATE rewards SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, [
        ...vals,
        now(),
        id,
      ]);
      const was: Record<string, unknown> = {};
      for (const k of keys) {
        const v = before[k];
        was[k] =
          v == null
            ? null
            : k === 'active'
              ? !!Number(v)
              : ['cost_gp', 'stock', 'sort_order'].includes(k)
                ? Number(v)
                : v;
      }
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'reward_update',
        target: `reward:${id}`,
        payload: { before: was, after: b },
      });
    });
    res.json(await rewardRow(getPool(), id));
  }),
);

// ── picture ───────────────────────────────────────────────────────────────────────────────────

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_PIXELS = 16_000_000;

function uploadOf(field: string): RequestHandler {
  const single = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_BYTES, files: 1, fields: 0 },
  }).single(field);
  return (req, res, next) =>
    single(req, res, (err?: unknown) => {
      if (!err) return next();
      if ((err as { code?: string }).code === 'LIMIT_FILE_SIZE') return next(err);
      next(err instanceof multer.MulterError ? bad('IMAGE_INVALID', err.message) : err);
    });
}

/** File type from the first bytes (the browser's mimetype is not trusted). */
function sniff(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return 'png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP')
    return 'webp';
  return null;
}

const SUBDIR = 'rewards';
const publicPrefix = () => `${config().UPLOAD_PUBLIC_URL.replace(/\/$/, '')}/${SUBDIR}/`;

/** Remove an earlier picture of ours (only files in UPLOAD_DIR/rewards/, never anything else). */
async function removeOld(url: string | null) {
  if (!url?.startsWith(publicPrefix())) return;
  const name = basename(url.slice(publicPrefix().length));
  if (!/^r\d+-[a-z0-9]+\.(webp|png|jpg)$/.test(name)) return;
  try {
    await unlink(join(resolve(config().UPLOAD_DIR), SUBDIR, name));
  } catch (err) {
    log.warn({ err, url }, 'old reward picture not removed');
  }
}

type SharpModule = NonNullable<Awaited<ReturnType<typeof loadSharp>>>;

async function measure(sharp: SharpModule, data: Buffer): Promise<{ width: number; height: number }> {
  const meta = await sharp(data, { limitInputPixels: false })
    .metadata()
    .catch(() => null);
  if (!meta?.width || !meta.height) throw bad('IMAGE_INVALID', 'The picture could not be read');
  if (meta.width * meta.height > MAX_PIXELS) throw bad('IMAGE_TOO_DETAILED', undefined, { max_pixels: MAX_PIXELS });
  const lying = (meta.orientation ?? 1) >= 5;
  return lying ? { width: meta.height, height: meta.width } : { width: meta.width, height: meta.height };
}

const tileOf = (sharp: SharpModule, data: Buffer) =>
  sharp(data, { limitInputPixels: MAX_PIXELS })
    .rotate()
    .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer()
    .catch(() => {
      throw bad('IMAGE_INVALID', 'The picture could not be read');
    });

async function saveTile(id: number, data: Buffer, ext: string): Promise<string> {
  const dir = join(resolve(config().UPLOAD_DIR), SUBDIR);
  await mkdir(dir, { recursive: true });
  const name = `r${id}-${randomBytes(6).toString('hex')}.${ext}`;
  await writeFile(join(dir, name), data);
  return `${publicPrefix()}${name}`;
}

interface RewardFiles {
  name_th: string;
  kind: RewardKind | null;
  image_url: string | null;
  file_url: string | null;
}

async function rewardFiles(db: Db, id: number, lock = false): Promise<RewardFiles> {
  const r = await one<RewardFiles>(
    db,
    `SELECT name_th, kind, image_url, file_url FROM rewards WHERE id = ? AND deleted_at IS NULL${lock ? ' FOR UPDATE' : ''}`,
    [id],
  );
  if (!r) throw notFound('REWARD_NOT_FOUND');
  return r;
}

adminRewardsRouter.post(
  '/admin/rewards/:id/image',
  ...staffSession(),
  uploadOf('image'),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const file = req.file;
    if (!file?.buffer?.length) throw bad('IMAGE_INVALID', 'Send the picture as multipart field "image"');
    const type = sniff(file.buffer);
    if (!type) throw bad('IMAGE_INVALID', 'JPEG, PNG or WebP only');
    await rewardFiles(getPool(), id);

    let data: Buffer = file.buffer;
    let ext: string = type;
    const sharp = await loadSharp();
    if (sharp) {
      await measure(sharp, file.buffer);
      data = await tileOf(sharp, file.buffer);
      ext = 'webp';
    }
    const url = await saveTile(id, data, ext);
    const before = await tx(async (conn) => {
      const was = await rewardFiles(conn, id, true);
      await exec(conn, 'UPDATE rewards SET image_url = ?, updated_at = ? WHERE id = ?', [url, now(), id]);
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'reward_image',
        target: `reward:${id}`,
        payload: { before: was.image_url, after: url, bytes: data.length },
      });
      return was;
    }).catch(async (err) => {
      await removeOld(url);
      throw err;
    });
    await removeOld(before.image_url);
    res.json(await rewardRow(getPool(), id));
  }),
);

adminRewardsRouter.delete(
  '/admin/rewards/:id/image',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const before = await tx(async (conn) => {
      const was = await rewardFiles(conn, id, true);
      await exec(conn, 'UPDATE rewards SET image_url = NULL, updated_at = ? WHERE id = ?', [now(), id]);
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'reward_image',
        target: `reward:${id}`,
        payload: { before: was.image_url, after: null },
      });
      return was;
    });
    await removeOld(before.image_url);
    res.json(await rewardRow(getPool(), id));
  }),
);

adminRewardsRouter.post(
  '/admin/rewards/:id/file',
  ...staffSession(),
  uploadOf('file'),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const upload = req.file?.buffer;
    const type = upload?.length ? sniff(upload) : null;
    if (!upload || (type !== 'png' && type !== 'jpg'))
      throw bad('IMAGE_INVALID', 'Send a PNG or JPEG as multipart field "file"');
    await rewardFiles(getPool(), id);
    const sharp = await loadSharp();
    if (!sharp) throw new AppError('IMAGE_SERVICE_UNAVAILABLE', 503);
    const { width, height } = await measure(sharp, upload);
    if (height <= width) throw bad('IMAGE_NOT_PORTRAIT', undefined, { width, height });

    const upright = sharp(upload, { limitInputPixels: MAX_PIXELS }).rotate();
    const clean = await (type === 'png' ? upright.png() : upright.jpeg({ quality: 95, chromaSubsampling: '4:4:4' }))
      .toBuffer()
      .catch(() => {
        throw bad('IMAGE_INVALID', 'The picture could not be read');
      });
    const tile = await tileOf(sharp, clean);

    let url: string | null = null;
    let name: string | null = null;
    let before: RewardFiles;
    try {
      url = await saveTile(id, tile, 'webp');
      name = await saveWallpaper(id, clean, type);
      before = await tx(async (conn) => {
        const was = await rewardFiles(conn, id, true);
        await exec(
          conn,
          "UPDATE rewards SET file_url = ?, image_url = ?, kind = 'wallpaper', updated_at = ? WHERE id = ?",
          [name, url, now(), id],
        );
        await audit(conn, {
          actorType: 'staff',
          actorId: req.staff!.sub,
          action: 'reward_file',
          target: `reward:${id}`,
          payload: { replaced: was.file_url != null, kind_before: was.kind, type, width, height, bytes: clean.length },
        });
        return was;
      });
    } catch (err) {
      await Promise.all([removeOld(url), removeWallpaper(name)]);
      throw err;
    }
    await removeOld(before.image_url);
    if (before.file_url && !(await wallpaperInUse(getPool(), id, before.file_url)))
      await removeWallpaper(before.file_url);
    res.json(await rewardRow(getPool(), id));
  }),
);

adminRewardsRouter.delete(
  '/admin/rewards/:id',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const gone = await tx(async (conn) => {
      const was = await rewardFiles(conn, id, true);
      if (was.kind === 'tree') throw conflict('TREE_REWARD_FIXED');
      const keep = was.file_url != null && (await wallpaperInUse(conn, id, was.file_url));
      const at = now();
      await exec(conn, 'UPDATE rewards SET active = 0, deleted_at = ?, updated_at = ? WHERE id = ?', [at, at, id]);
      if (!keep) await exec(conn, 'UPDATE rewards SET image_url = NULL, file_url = NULL WHERE id = ?', [id]);
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'reward_delete',
        target: `reward:${id}`,
        payload: { name_th: was.name_th, kind: was.kind, file_kept: keep },
      });
      return keep ? null : was;
    });
    if (gone) await Promise.all([removeOld(gone.image_url), removeWallpaper(gone.file_url)]);
    res.json({ ok: true });
  }),
);
