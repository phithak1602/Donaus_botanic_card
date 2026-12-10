// Playwright globalTeardown: put the e2e database's park hours back (prepare-db.ts opened the park all day).
import { closeDb } from './db';
import { restoreHours } from './prepare-db';

export default async function teardown() {
  await restoreHours();
  await closeDb();
}
