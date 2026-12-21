// Reward items bought with GP (rewards table; docs/08 AdminSettings "ของรางวัลแลกด้วย GP (ราคา สต็อก เปิดแลก)"),
// managed from AdminShops: list (admin + staff), create / change / picture (admin only: GP prices are game settings).
// stock null = unlimited. Pictures go to UPLOAD_DIR/rewards/ and are served under UPLOAD_PUBLIC_URL (app.ts).
import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { randomBytes } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { z } from 'zod';
import type { AdminRewardRow, RewardKind } from '@bcq/shared';
import { REWARD_KINDS } from '@bcq/shared';
import { config } from '../../config';
import { exec, getPool, one, q, tx, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { ah, bad, notFound } from '../../lib/errors';
import { idParam, parse } from '../../lib/http';
import { log } from '../../lib/log';
import { now } from '../../lib/time';
import { staffSession } from '../admin/staff';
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
  active: number;
  sort_order: number;
  redeemed: number;
}

const COLS = `w.id, w.name_th, w.name_en, w.name_zh, w.cost_gp, w.stock, w.kind, w.image_url, w.active, w.sort_order,
  (SELECT COUNT(*) FROM redemptions r WHERE r.reward_id = w.id AND r.status = 'redeemed') AS redeemed`;

const toRow = (r: RewardDbRow): AdminRewardRow => ({
  id: Number(r.id),
  name_th: r.name_th,
  name_en: r.name_en,
  name_zh: r.name_zh,
  cost_gp: Number(r.cost_gp),
  stock: r.stock == null ? null : Number(r.stock),
  kind: r.kind ?? null,
  image: r.image_url ?? null,
  active: !!Number(r.active),
  sort_order: Number(r.sort_order),
  redeemed: Number(r.redeemed ?? 0),
});

async function rewardRow(db: Db, id: number): Promise<AdminRewardRow> {
  const r = await one<RewardDbRow>(db, `SELECT ${COLS} FROM rewards w WHERE w.id = ?`, [id]);
  if (!r) throw notFound('REWARD_NOT_FOUND');
  return toRow(r);
}

adminRewardsRouter.get(
  '/admin/rewards',
  ...staffSession(),
  ah(async (_req, res) => {
    const rows = await q<RewardDbRow>(
      getPool(),
      `SELECT ${COLS} FROM rewards w ORDER BY w.active DESC, w.sort_order, w.id`,
    );
    res.set('Cache-Control', 'no-store');
    res.json(rows.map(toRow));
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
  kind: z.enum(REWARD_KINDS).nullable(),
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
  ...staffSession('admin'),
  ah(async (req, res) => {
    const b = parse(createBody, req.body);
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
          b.active === false ? 0 : 1,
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
        payload: { ...b, sort_order: order },
      });
      return newId;
    });
    res.status(201).json(await rewardRow(getPool(), id));
  }),
);

adminRewardsRouter.patch(
  '/admin/rewards/:id',
  ...staffSession('admin'),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const b = parse(patchBody, req.body);
    await tx(async (conn) => {
      const before = await one<Record<string, unknown>>(
        conn,
        `SELECT id, ${PATCH_COLS.join(', ')} FROM rewards WHERE id = ? FOR UPDATE`,
        [id],
      );
      if (!before) throw notFound('REWARD_NOT_FOUND');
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
const multerSingle = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 0 },
}).single('image');
/** multer with its errors as API errors: too big → 413 TOO_LARGE (error middleware), anything else → 400 IMAGE_INVALID */
const upload: RequestHandler = (req, res, next) =>
  multerSingle(req, res, (err?: unknown) => {
    if (!err) return next();
    if ((err as { code?: string }).code === 'LIMIT_FILE_SIZE') return next(err);
    next(err instanceof multer.MulterError ? bad('IMAGE_INVALID', err.message) : err);
  });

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

/** Remove an earlier picture of ours (only files in UPLOAD_DIR/rewards/, never anything else). */
async function removeOld(url: string | null) {
  if (!url) return;
  const c = config();
  const prefix = `${c.UPLOAD_PUBLIC_URL.replace(/\/$/, '')}/${SUBDIR}/`;
  if (!url.startsWith(prefix)) return;
  const name = basename(url.slice(prefix.length));
  if (!/^r\d+-[a-z0-9]+\.(webp|png|jpg)$/.test(name)) return;
  try {
    await unlink(join(resolve(c.UPLOAD_DIR), SUBDIR, name));
  } catch (err) {
    log.warn({ err, url }, 'old reward picture not removed');
  }
}

adminRewardsRouter.post(
  '/admin/rewards/:id/image',
  ...staffSession('admin'),
  upload,
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const file = req.file;
    if (!file?.buffer?.length) throw bad('IMAGE_INVALID', 'Send the picture as multipart field "image"');
    const type = sniff(file.buffer);
    if (!type) throw bad('IMAGE_INVALID', 'JPEG, PNG or WebP only');
    const before = await one<{ image_url: string | null }>(getPool(), 'SELECT image_url FROM rewards WHERE id = ?', [
      id,
    ]);
    if (!before) throw notFound('REWARD_NOT_FOUND');

    let data: Buffer = file.buffer;
    let ext: string = type;
    const sharp = await loadSharp();
    if (sharp) {
      try {
        data = await sharp(file.buffer)
          .rotate()
          .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 82 })
          .toBuffer();
        ext = 'webp';
      } catch {
        throw bad('IMAGE_INVALID', 'The picture could not be read');
      }
    }
    const c = config();
    const dir = join(resolve(c.UPLOAD_DIR), SUBDIR);
    await mkdir(dir, { recursive: true });
    const name = `r${id}-${randomBytes(6).toString('hex')}.${ext}`;
    await writeFile(join(dir, name), data);
    const url = `${c.UPLOAD_PUBLIC_URL.replace(/\/$/, '')}/${SUBDIR}/${name}`;

    await tx(async (conn) => {
      await exec(conn, 'UPDATE rewards SET image_url = ?, updated_at = ? WHERE id = ?', [url, now(), id]);
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'reward_image',
        target: `reward:${id}`,
        payload: { before: before.image_url, after: url, bytes: data.length },
      });
    });
    await removeOld(before.image_url);
    res.json(await rewardRow(getPool(), id));
  }),
);

adminRewardsRouter.delete(
  '/admin/rewards/:id/image',
  ...staffSession('admin'),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const before = await one<{ image_url: string | null }>(getPool(), 'SELECT image_url FROM rewards WHERE id = ?', [
      id,
    ]);
    if (!before) throw notFound('REWARD_NOT_FOUND');
    await tx(async (conn) => {
      await exec(conn, 'UPDATE rewards SET image_url = NULL, updated_at = ? WHERE id = ?', [now(), id]);
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'reward_image',
        target: `reward:${id}`,
        payload: { before: before.image_url, after: null },
      });
    });
    await removeOld(before.image_url);
    res.json(await rewardRow(getPool(), id));
  }),
);
