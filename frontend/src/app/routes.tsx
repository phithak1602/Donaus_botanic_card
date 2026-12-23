// Route table (docs/02-screens.md). Pages live in src/pages/<area>/<Name>/index.tsx and are lazy loaded,
// so the shop (/shop) and back office (/admin) are separate chunks. A page file that does not exist yet
// renders a placeholder instead of breaking the build.
import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { Navigate, type RouteObject } from 'react-router';
import { PageFallback, NotBuilt } from './PageFallback';
import { FitScreen, type FitMode } from './FitScreen';
import PinGate from './PinGate';

const pages = import.meta.glob<{ default: ComponentType<any> }>('../pages/**/index.tsx');

function page(path: string, props?: Record<string, unknown>): ReactNode {
  const key = `../pages/${path}/index.tsx`;
  const loader = pages[key];
  if (!loader) return <NotBuilt name={path} />;
  const C = lazyCache[key] ?? (lazyCache[key] = lazy(loader));
  return (
    <Suspense fallback={<PageFallback />}>
      <C {...props} />
    </Suspense>
  );
}
const lazyCache: Record<string, ComponentType<any>> = {};

/** How a phone page meets the screen (FitScreen): long lists scroll at full size, mini games / camera pages size
 *  themselves, every other page is zoomed down to fit one screen. The TabBar stays at the bottom either way (sticky).
 *  Owner, 2026-12-09: "the title is one size on the menu and another on History, the layout jumps": a zoomed page
 *  shrinks its header too, so the tab-bar pages and the pages they open keep full size and scroll instead
 *  (Profile, Settings, Rewards, Collection, DuelLobby; was fit for Collection and Rewards since 2026-12-08). */
const SCROLL_PAGES = new Set([
  'player/Profile',
  'player/Settings',
  'player/Rewards',
  'player/Collection',
  'player/DuelLobby',
  'player/Leaderboard',
  'player/RunHistory',
  'player/GPHistory',
  'player/Legal',
  'player/ShopList',
  'player/DuelHistory',
  'player/DuelRanking',
  'player/DuelRank',
  'player/DeckBuilder',
  'shop/ShopHistory',
]);
// camera pages size themselves: Safari draws a <video> inside a CSS-zoomed page off its box (owner, 2026-12-08:
// the Scanner's camera did not line up with the frame)
const SELF_SIZED_PAGES = new Set([
  'player/HowTo',
  'player/GamePlay',
  'player/ARPhoto',
  'player/ExplorerAR',
  'player/Scanner',
]);
const fitMode = (p: string): FitMode => (SCROLL_PAGES.has(p) ? 'scroll' : SELF_SIZED_PAGES.has(p) ? 'none' : 'fit');
const PIN_GATED = new Set(['player/MapScreen', 'player/Mode']);
const phonePage = (p: string, props?: Record<string, unknown>) => {
  const fit = <FitScreen mode={fitMode(p)}>{page(p, props)}</FitScreen>;
  return PIN_GATED.has(p) ? <PinGate>{fit}</PinGate> : fit;
};

const player: [string, string, Record<string, unknown>?][] = [
  ['/', 'player/Main'],
  ['/login', 'player/Login'],
  ['/login/pick', 'player/LoginPick'],
  ['/set-pin', 'player/SetPin'],
  ['/start/mode', 'player/Mode'],
  ['/start/register', 'player/Register'],
  ['/start/pay', 'player/Payment'],
  ['/start/pay/success', 'player/PaySuccess'],
  ['/start/pay/failed', 'player/Status', { kind: 'pay-failed' }],
  ['/join', 'player/JoinGroup'],
  ['/join/invalid', 'player/Status', { kind: 'group-code' }],
  ['/group/:groupId', 'player/GroupHost'],
  ['/tutorial', 'player/Tutorial'],
  ['/howto', 'player/HowTo'],
  ['/permissions', 'player/Permissions'],
  ['/map', 'player/MapScreen'],
  ['/scan', 'player/Scanner'],
  ['/station/:id', 'player/Station'],
  ['/station/:id/intro', 'player/GameIntro'],
  ['/station/:id/play', 'player/GamePlay'],
  ['/station/:id/fallback', 'player/FallbackNotice'],
  ['/station/:id/result', 'player/Result'],
  ['/cards', 'player/Collection'],
  ['/cards/:id', 'player/CardDetail'],
  ['/cards/:id/quiz', 'player/BonusQuiz'],
  ['/sign/:plantId', 'player/SignScan'],
  ['/run/complete', 'player/RunComplete'],
  ['/run/review', 'player/RunReview'],
  ['/run/photo', 'player/ARPhoto'],
  ['/explore/:spotId', 'player/ExplorerAR'],
  ['/rewards', 'player/Rewards'],
  ['/rewards/shops', 'player/ShopList'],
  ['/rewards/redeem/:token', 'player/RedeemQR'],
  ['/rewards/history', 'player/GPHistory'],
  ['/leaderboard', 'player/Leaderboard'],
  ['/me', 'player/Profile'],
  ['/me/runs', 'player/RunHistory'],
  ['/me/settings', 'player/Settings'],
  ['/legal/:doc', 'player/Legal'],
  ['/duel', 'player/DuelLobby'],
  ['/duel/history', 'player/DuelHistory'],
  ['/duel/ranking', 'player/DuelRanking'],
  ['/duel/rank', 'player/DuelRank'],
  ['/duel/room', 'player/DuelRoom'],
  ['/duel/match', 'player/DuelMatching'],
  ['/duel/deck', 'player/DeckBuilder'],
  ['/duel/play/:matchId', 'player/DuelMatch'],
  ['/duel/play/:matchId/result', 'player/DuelOutcome'],
  ['/err/:kind', 'player/Status'],
  ['/404', 'player/Status', { kind: 'not-found' }],
];

const shop: [string, string][] = [
  ['/shop', 'shop/ShopScan'],
  ['/shop/login', 'shop/ShopLogin'],
  ['/shop/scan', 'shop/ShopScan'],
  ['/shop/confirm/:token', 'shop/ShopConfirm'],
  ['/shop/history', 'shop/ShopHistory'],
  ['/t/:token', 'shop/TreeClaim'],
];

const admin: [string, string][] = [
  ['/admin/login', 'admin/AdminLogin'],
  ['/admin', 'admin/AdminDashboard'],
  ['/admin/stats', 'admin/AdminStats'],
  ['/admin/cards', 'admin/AdminCards'],
  ['/admin/cards/:id', 'admin/AdminCardEdit'],
  ['/admin/stations', 'admin/AdminStations'],
  ['/admin/stations/qr-print', 'admin/AdminQRPrint'],
  ['/admin/stations/:target', 'admin/AdminStationConfig'],
  ['/admin/shops', 'admin/AdminShops'],
  ['/admin/pins', 'admin/AdminPlayers'],
  ['/admin/finance', 'admin/AdminFinance'],
  ['/admin/review', 'admin/AdminReview'],
  ['/admin/feedback', 'admin/AdminFeedback'],
  ['/admin/settings', 'admin/AdminSettings'],
];

// written inline (not LAB_ENABLED from env.ts) so the production build can drop the Lab chunks entirely
const Lab =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_LAB === 'true' ? lazy(() => import('../lab/LabRoutes')) : null;

export function buildRoutes(): RouteObject[] {
  const r: RouteObject[] = [
    ...player.map(([path, p, props]) => ({ path, element: phonePage(p, props) })),
    ...shop.map(([path, p]) => ({ path, element: phonePage(p) })),
    ...admin.map(([path, p]) => ({ path, element: page(p) })),
    // the Preload page became the map's download popup (owner, 2026-12-08): old links / bookmarks land on the map
    { path: '/preload', element: <Navigate to="/map" replace /> },
  ];
  if (Lab)
    r.push({
      path: '/lab/*',
      element: (
        <Suspense fallback={<PageFallback />}>
          <Lab />
        </Suspense>
      ),
    });
  r.push({ path: '*', element: phonePage('player/Status', { kind: 'not-found' }) });
  return r;
}
