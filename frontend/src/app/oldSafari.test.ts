import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  }, 30_000);
}

describe('iPhones with Safari older than 16.4', () => {
  it('get no regular expression with a lookbehind, which stops the whole app there', () => {
    const hits = ['frontend/src', 'shared/src']
      .flatMap((dir) => sources(join(root, dir)))
      .filter((path) => /\(\?<[=!]/.test(readFileSync(path, 'utf8')))
      .map((path) => relative(root, path));
    expect(hits).toEqual([]);
  }, 30_000);
});
