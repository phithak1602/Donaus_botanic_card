const SAFE_PATHS = new Set([
  '/',
  '/map',
  '/me',
  '/me/runs',
  '/me/settings',
  '/cards',
  '/rewards',
  '/rewards/history',
  '/leaderboard',
  '/duel',
  '/duel/history',
  '/duel/ranking',
  '/duel/rank',
  '/start/mode',
  '/login',
]);

export const UPDATE_CHECK_MS = 30 * 60 * 1000;

export function safeToReload(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return SAFE_PATHS.has(path);
}

export function dueForCheck(now: number, lastCheck: number): boolean {
  return now - lastCheck >= UPDATE_CHECK_MS;
}
