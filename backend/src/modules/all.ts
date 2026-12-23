import type { Router } from 'express';
import { authRouter } from './auth';
import { usersRouter } from './users';
import { ordersRouter } from './orders';
import { paymentsRouter } from './payments';
import { groupsRouter } from './groups';
import { runsRouter } from './runs';
import { stationsRouter } from './stations';
import { checkinsRouter } from './checkins';
import { signsRouter } from './signs';
import { adminRouter } from './admin';
import { playsRouter } from './plays';
import { cardsRouter } from './cards';
import { ledgerRouter } from './ledger';
import { rewardsRouter } from './rewards';
import { redemptionsRouter } from './redemptions';
import { shopRouter } from './shop';
import { exploreRouter } from './explore';
import { shareRouter } from './share';
import { leaderboardRouter } from './leaderboard';
import { adminShopsRouter } from './admin-shops';
import { meRouter } from './me';
import { duelRouter } from './duel';
import { adminReviewRouter } from './admin-review';
import { adminCardsRouter } from './admin-cards';
import { adminFinanceRouter } from './admin-finance';
import { reviewsRouter } from './reviews';
import { treeClaimRouter } from './trees/claim';

// List every API module router here.
export const routers: Router[] = [
  authRouter,
  usersRouter,
  ordersRouter,
  paymentsRouter,
  groupsRouter,
  runsRouter,
  stationsRouter,
  checkinsRouter,
  signsRouter,
  adminRouter,
  playsRouter,
  cardsRouter,
];

// phase 5a: GP history, rewards, redemptions, shop app
routers.push(ledgerRouter, rewardsRouter, redemptionsRouter, shopRouter);

// phase 4: explorer spots + plays, share images (run summary lives in runsRouter)
routers.push(exploreRouter, shareRouter);
routers.push(leaderboardRouter);
routers.push(adminShopsRouter); // phase 6: AdminShops (shops, shop staff accounts, rewards)
routers.push(meRouter); // Profile / RunHistory (+ receipt PDF) / Legal
routers.push(duelRouter); // phase 5: duel deck/history REST + Socket.IO /duel
routers.push(adminReviewRouter); // phase 6: AdminReview (flagged plays, reported names)
routers.push(adminCardsRouter); // phase 6: AdminCards / AdminCardEdit (seasons, plants per station, card templates)
routers.push(adminFinanceRouter); // phase 6: AdminDashboard / AdminFinance / AdminSettings (+ expire-orders job)
routers.push(reviewsRouter);
routers.push(treeClaimRouter);
