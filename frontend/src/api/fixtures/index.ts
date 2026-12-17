// Mock layer for ?fixture=design: API-shaped answers built from the design's sample values
// (handoff/design/screens/*.dc.html _vals: GP 1,940, nickname "นักสำรวจใบไม้", station 9 …).
// Each file in this folder exports `routes: FixtureRoute[]` (one file per area, picked up automatically).
// Only reachable with LAB_ENABLED + ?fixture=design.
import { ApiError } from '../client';

export type FixtureHandler = (
  params: Record<string, string>,
  body: any,
  query: URLSearchParams,
) => unknown | Promise<unknown>;
export type FixtureRoute = [method: string, pattern: string, handler: FixtureHandler];

const modules = import.meta.glob<{ routes: FixtureRoute[] }>(['./*.ts', '!./*.test.ts'], { eager: true });
const all: FixtureRoute[] = Object.entries(modules)
  .filter(([k]) => !k.endsWith('/index.ts'))
  .flatMap(([, m]) => m.routes ?? []);

function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/').filter(Boolean);
  const a = path.split('/').filter(Boolean);
  if (p.length !== a.length) return null;
  const out: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) out[p[i].slice(1)] = decodeURIComponent(a[i]);
    else if (p[i] !== a[i]) return null;
  }
  return out;
}

export async function resolveFixture(method: string, url: string, body?: unknown) {
  const [path, qs] = url.split('?');
  for (const [m, pattern, handler] of all) {
    if (m !== method) continue;
    const params = match(pattern, path);
    if (params) return structuredClone(await handler(params, body, new URLSearchParams(qs)));
  }
  // a page asked for something no fixture answers: say so (e2e/demo fails on it)
  console.warn(`[fixture] missing ${method} ${path}`);
  throw new ApiError('FIXTURE_MISSING', 404, `no fixture for ${method} ${path}`);
}
