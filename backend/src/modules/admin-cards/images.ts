// Card art and game pictures (docs/07 "อัปโหลดภาพการ์ด", multer like AdminShops reward pictures): JPEG/PNG/WebP
// checked by their first bytes, at most UPLOAD_MAX_MB (413 TOO_LARGE), turned into WebP with sharp (alpha kept for
// cut-outs) and written to UPLOAD_DIR/cards/, served under UPLOAD_PUBLIC_URL (app.ts).
//   slot=art          card art (≤ 1024 px), saved on the card
//   slot=<game slot>  a picture a game of the card reads (game_assets), saved on the card
//   slot=item         picture of a game item: only stored, the URL goes into the next items PATCH
// Files are never deleted: a copied season points at the same files, and the audit log keeps the old URLs.
import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { CARD_ART_SIZE, type AdminImageUploaded } from '@bcq/shared';
import { config } from '../../config';
import { getPool, json, tx } from '../../db';
import { ah, bad } from '../../lib/errors';
import { idParam, parse } from '../../lib/http';
import { staffSession } from '../admin/staff';
import { loadSharp } from '../share/render';
import { allowedGames, guardSeason, requireTemplate, slotsOf, toTemplate, type TemplateDbRow } from './service';
import { writeChange } from './templates';

export const adminCardImagesRouter = Router();

const SUBDIR = 'cards';
let multerSingle: RequestHandler | null = null;
/** multer with its errors as API errors: too big → 413 TOO_LARGE (error middleware), anything else → 400 IMAGE_INVALID */
const upload: RequestHandler = (req, res, next) => {
  multerSingle ??= multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: Math.round(config().UPLOAD_MAX_MB * 1024 * 1024), files: 1, fields: 0 },
  }).single('image');
  multerSingle(req, res, (err?: unknown) => {
    if (!err) return next();
    if ((err as { code?: string }).code === 'LIMIT_FILE_SIZE') return next(err);
    next(err instanceof multer.MulterError ? bad('IMAGE_INVALID', err.message) : err);
  });
};

/** File type from the first bytes (the browser's mimetype is not trusted). */
export function sniff(buf: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return 'png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP')
    return 'webp';
  return null;
}

const slotQuery = z.object({ slot: z.string().regex(/^[a-z_]{2,40}$/) });

/** Which upload the slot is for this card ('art' | 'item' | an image slot of its games). */
function checkSlot(t: TemplateDbRow, slot: string): 'art' | 'item' | 'game' {
  if (slot === 'art') return 'art';
  const games = allowedGames(t);
  if (slot === 'item') {
    if (!games.some((g) => g === 'folkswipe' || g === 'fb_planthome'))
      throw bad('SLOT_NOT_USED', 'No game of this card uses items', { slot });
    return 'item';
  }
  const { image } = slotsOf(games);
  if (!image.has(slot))
    throw bad('SLOT_NOT_USED', `No game of this card reads the picture "${slot}"`, {
      slot,
      allowed: ['art', ...image],
    });
  return 'game';
}

adminCardImagesRouter.post(
  '/admin/card-templates/:id/images',
  ...staffSession(),
  upload,
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { slot } = parse(slotQuery, req.query);
    const db = getPool();
    const t0 = await requireTemplate(db, id);
    guardSeason(t0.season_status, 'content');
    const kind = checkSlot(t0, slot);
    const file = req.file;
    if (!file?.buffer?.length) throw bad('IMAGE_INVALID', 'Send the picture as multipart field "image"');
    const type = sniff(file.buffer);
    if (!type) throw bad('IMAGE_INVALID', 'JPEG, PNG or WebP only');

    let data: Buffer = file.buffer;
    let ext: string = type;
    let width: number | null = null;
    let height: number | null = null;
    const sharp = await loadSharp();
    if (sharp) {
      try {
        const meta = await sharp(file.buffer).metadata();
        width = meta.width ?? null;
        height = meta.height ?? null;
        const max = kind === 'art' ? CARD_ART_SIZE : 1600;
        data = await sharp(file.buffer)
          .rotate()
          .resize(max, max, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 84, alphaQuality: 100 })
          .toBuffer();
        ext = 'webp';
      } catch {
        throw bad('IMAGE_INVALID', 'The picture could not be read');
      }
    }
    const c = config();
    const dir = join(resolve(c.UPLOAD_DIR), SUBDIR);
    await mkdir(dir, { recursive: true });
    const name = `t${id}-${slot.replace(/_/g, '-')}-${randomBytes(6).toString('hex')}.${ext}`;
    await writeFile(join(dir, name), data);
    const url = `${c.UPLOAD_PUBLIC_URL.replace(/\/$/, '')}/${SUBDIR}/${name}`;

    if (kind !== 'item') {
      await tx(async (conn) => {
        const t = await requireTemplate(conn, id, true);
        guardSeason(t.season_status, 'content');
        const meta = { bytes: data.length, width, height };
        if (kind === 'art') {
          await writeChange(
            conn,
            req.staff!.sub,
            t,
            {
              sets: { art_url: url },
              plantSets: {},
              before: { art_url: t.art_url },
              after: { art_url: url, ...meta },
              content: true,
              langs: new Set(),
            },
            'card_image',
          );
        } else {
          const raw = json<any>(t.game_assets, null);
          const next = raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : {};
          const before = typeof next[slot] === 'string' ? next[slot] : null;
          next[slot] = url;
          await writeChange(
            conn,
            req.staff!.sub,
            t,
            {
              sets: { game_assets: JSON.stringify(next) },
              plantSets: {},
              before: { [`game_assets.${slot}`]: before },
              after: { [`game_assets.${slot}`]: url, ...meta },
              content: true,
              langs: new Set(),
            },
            'card_image',
          );
        }
      });
    }
    const out: AdminImageUploaded = {
      url,
      width,
      height,
      template: await toTemplate(db, await requireTemplate(db, id)),
    };
    res.status(201).json(out);
  }),
);

const delParams = z.object({ id: z.coerce.number().int().positive(), slot: z.string().regex(/^[a-z_]{2,40}$/) });

adminCardImagesRouter.delete(
  '/admin/card-templates/:id/images/:slot',
  ...staffSession(),
  ah(async (req, res) => {
    const { id, slot } = parse(delParams, req.params);
    await tx(async (conn) => {
      const t = await requireTemplate(conn, id, true);
      guardSeason(t.season_status, 'content');
      const kind = checkSlot(t, slot);
      if (kind === 'item') throw bad('SLOT_NOT_USED', 'Item pictures are removed with an items PATCH');
      if (kind === 'art') {
        if (!t.art_url) return;
        await writeChange(
          conn,
          req.staff!.sub,
          t,
          {
            sets: { art_url: null },
            plantSets: {},
            before: { art_url: t.art_url },
            after: { art_url: null },
            content: true,
            langs: new Set(),
          },
          'card_image',
        );
        return;
      }
      const raw = json<any>(t.game_assets, null);
      if (!raw || typeof raw !== 'object' || raw[slot] == null) return;
      const next = { ...raw };
      const before = next[slot];
      delete next[slot];
      await writeChange(
        conn,
        req.staff!.sub,
        t,
        {
          sets: { game_assets: Object.keys(next).length ? JSON.stringify(next) : null },
          plantSets: {},
          before: { [`game_assets.${slot}`]: before },
          after: { [`game_assets.${slot}`]: null },
          content: true,
          langs: new Set(),
        },
        'card_image',
      );
    });
    const db = getPool();
    res.json(await toTemplate(db, await requireTemplate(db, id)));
  }),
);
