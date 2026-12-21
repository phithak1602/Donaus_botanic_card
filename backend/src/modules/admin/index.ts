// Back office (/api/admin/*, adminIpGuard in app.ts): staff session + stations/QR + explorer spots. Later phases add their routers here.
import { Router } from 'express';
import { gameConfigRouter } from '../game-config';
import { adminRankingRouter } from '../leaderboard/admin';
import { adminExploreSpotsRouter } from './explore-spots';
import { adminPlayersRouter } from './players';
import { adminStationContentRouter } from './station-content';
import { adminStationsRouter } from './stations';
import { staffRouter } from './staff';
import { adminStatsRouter } from './stats';

export const adminRouter = Router();
adminRouter.use(staffRouter);
adminRouter.use(adminStatsRouter);
adminRouter.use(adminRankingRouter);
adminRouter.use(adminStationsRouter);
adminRouter.use(adminStationContentRouter);
adminRouter.use(adminExploreSpotsRouter);
adminRouter.use(adminPlayersRouter);
adminRouter.use(gameConfigRouter);
