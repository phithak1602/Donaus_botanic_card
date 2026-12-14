// Builds frontend/public/locales/{th,en,zh}.json = handoff i18n (src/i18n/base) + keys added during the build
// (src/i18n/extra/*.json, each { "key": ["th", "en", "zh"] }), e.g. keys with {{variables}} that replace
// design strings containing sample numbers (docs/09). Run automatically before dev/build.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const base = resolve(here, '../src/i18n/base');
const extraDir = resolve(here, '../src/i18n/extra');
const out = resolve(here, '../public/locales');
const langs = ['th', 'en', 'zh'];
const res = Object.fromEntries(langs.map((l) => [l, JSON.parse(readFileSync(resolve(base, `${l}.json`), 'utf8'))]));
let added = 0;
const problems = [];
for (const f of readdirSync(extraDir).filter((f) => f.endsWith('.json')).sort()) {
  const data = JSON.parse(readFileSync(resolve(extraDir, f), 'utf8'));
  for (const [key, vals] of Object.entries(data)) {
    if (!Array.isArray(vals) || vals.length !== 3 || vals.some((v) => typeof v !== 'string' || !v.length)) {
      problems.push(`${f}: ${key} must be ["th","en","zh"] with all 3 languages`);
      continue;
    }
    langs.forEach((l, i) => (res[l][key] = vals[i]));
    added++;
  }
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
mkdirSync(out, { recursive: true });
for (const l of langs) writeFileSync(resolve(out, `${l}.json`), JSON.stringify(res[l], null, 1) + '\n');
console.log(`locales: ${Object.keys(res.th).length} keys (${added} added in src/i18n/extra)`);
