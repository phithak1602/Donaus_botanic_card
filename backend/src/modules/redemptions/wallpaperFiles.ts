import { randomBytes } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { config } from '../../config';
import { one, type Db } from '../../db';
import { log } from '../../lib/log';

const NAME = /^w\d+-[a-f0-9]{32}\.(png|jpg)$/;

export const wallpaperDir = () => resolve(config().PRIVATE_DIR, 'wallpapers');

export function wallpaperType(name: string | null): 'png' | 'jpg' | null {
  const m = NAME.exec(name ?? '');
  return m ? (m[1] as 'png' | 'jpg') : null;
}

export async function saveWallpaper(rewardId: number, data: Buffer, type: 'png' | 'jpg'): Promise<string> {
  const name = `w${rewardId}-${randomBytes(16).toString('hex')}.${type}`;
  await mkdir(wallpaperDir(), { recursive: true });
  await writeFile(join(wallpaperDir(), name), data);
  return name;
}

export async function removeWallpaper(name: string | null): Promise<void> {
  if (!name || !wallpaperType(name)) return;
  try {
    await unlink(join(wallpaperDir(), name));
  } catch (err) {
    log.warn({ err }, 'wallpaper file not removed');
  }
}

export async function wallpaperInUse(db: Db, rewardId: number, name: string): Promise<boolean> {
  const r = await one<{ id: number }>(db, 'SELECT id FROM redemptions WHERE reward_id = ? AND file_url = ? LIMIT 1', [
    rewardId,
    name,
  ]);
  return !!r;
}
