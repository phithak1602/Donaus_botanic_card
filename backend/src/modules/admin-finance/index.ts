// Back office: AdminDashboard (/admin/dashboard), AdminFinance (/admin/finance/*, /admin/orders*, /admin/refunds*,
// /admin/players*, /admin/names/reported, /admin/export/*.csv) and AdminSettings (/admin/settings*).
// Contract: shared/src/api-admin-finance.ts. Dashboard, players and settings: admin + staff; orders, refunds, summary, exports: admin only.
import { Router } from 'express';
import { registerJob } from '../../jobs';
import { expireOrdersJob } from '../../jobs/expire-orders';
import { dashboardRouter } from './dashboard';
import { ordersRouter } from './orders';
import { playersRouter } from './players';
import { refundsRouter } from './refunds';
import { settingsRouter } from './settings';
import { todayRouter } from './today';

export const adminFinanceRouter = Router();
adminFinanceRouter.use(dashboardRouter, ordersRouter, refundsRouter, playersRouter, settingsRouter, todayRouter);

registerJob({ name: 'expire-orders', cron: '* * * * *', run: () => expireOrdersJob() });
