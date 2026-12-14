// Back office · cards and seasons (AdminCards, AdminCardEdit; contract shared/src/api-admin-cards.ts).
import { Router } from 'express';
import { adminCardImagesRouter } from './images';
import { adminSeasonsRouter } from './seasons';
import { adminTemplatesRouter } from './templates';

export const adminCardsRouter = Router();
adminCardsRouter.use(adminSeasonsRouter);
adminCardsRouter.use(adminTemplatesRouter);
adminCardsRouter.use(adminCardImagesRouter);
