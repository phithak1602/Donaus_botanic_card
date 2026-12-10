// Reads the settings rows from database/seed.sql and writes shared/src/defaults.generated.json.
// Game Lab (no backend) and unit tests use these seed values; the API always reads the live `settings` table.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const seed = readFileSync(resolve(here, '../../database/seed.sql'), 'utf8');
const start = seed.indexOf('INSERT INTO settings');
const end = seed.indexOf(';\n', start);
const block = seed.slice(start, end);
const re = /\(\s*'([a-z_]+)'\s*,\s*'((?:[^']|'')*)'\s*,/g;
const out = {};
let m;
while ((m = re.exec(block))) out[m[1]] = JSON.parse(m[2].replace(/''/g, "'"));
if (Object.keys(out).length < 20) throw new Error('expected 20 settings in seed.sql, got ' + Object.keys(out).length);
writeFileSync(resolve(here, '../src/defaults.generated.json'), JSON.stringify(out, null, 1) + '\n');
console.log('settings defaults:', Object.keys(out).length, 'keys');
