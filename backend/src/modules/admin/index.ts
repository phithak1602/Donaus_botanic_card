// Back office (/api/admin/*, adminIpGuard in app.ts): staff session + stations/QR + explorer spots. Later phases add their routers here.
import { Router } from 'express';
import { gameConfigRouter } from '../game-config';
import { adminExploreSpotsRouter } from './explore-spots';
import { adminPlayersRouter } from './players';
import { adminStationContentRouter } from './station-content';
import { adminStationsRouter } from './stations';
import { staffRouter } from './staff';

export const adminRouter = Router();
adminRouter.use(staffRouter);
adminRouter.use(adminStationsRouter);
adminRouter.use(adminStationContentRouter);
adminRouter.use(adminExploreSpotsRouter);
adminRouter.use(adminPlayersRouter);
adminRouter.use(gameConfigRouter);
