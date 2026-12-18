// Timed jobs (node-cron, Asia/Bangkok) in the same single process.
import cron from 'node-cron';
import { log } from '../lib/log';
import { expireRedemptionsJob } from './expire-redemptions';
import { sweepOrphanPinsJob } from './sweep-orphan-pins';
import { sweepRunReviewsJob } from './sweep-run-reviews';

type Job = { name: string; cron: string; run: () => Promise<unknown> };
const jobs: Job[] = [];

export function registerJob(j: Job) {
  jobs.push(j);
}

// built-in jobs (module jobs register themselves from their router files)
registerJob({ name: 'expire-redemptions', cron: '* * * * *', run: expireRedemptionsJob });
registerJob({ name: 'sweep-orphan-pins', cron: '17 * * * *', run: sweepOrphanPinsJob });
registerJob({ name: 'sweep-run-reviews', cron: '23 3 * * *', run: sweepRunReviewsJob });

export function startJobs() {
  if (process.env.BCQ_DISABLE_JOBS === '1') return;
  for (const j of jobs) {
    cron.schedule(
      j.cron,
      () => {
        j.run().catch((err) => log.error({ err, job: j.name }, 'job failed'));
      },
      { timezone: 'Asia/Bangkok', name: j.name },
    );
  }
  log.info({ jobs: jobs.map((j) => j.name) }, 'jobs scheduled');
}

export function listJobs() {
  return jobs;
}
