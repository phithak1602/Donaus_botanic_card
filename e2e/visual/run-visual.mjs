// npm run visual [-- Name1 Name2]  → runs screens.spec.ts and writes visual-report/index.html
// (design | actual | diff | % for every page).
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';

const names = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const card = process.argv.includes('--card');
if (!names.length && existsSync('visual-report')) rmSync('visual-report', { recursive: true, force: true });
mkdirSync('visual-report', { recursive: true });
const spec = card ? 'e2e/visual/card.spec.ts' : 'e2e/visual/screens.spec.ts';
const r = spawnSync('npx', ['playwright', 'test', spec, ...process.argv.slice(2).filter((a) => a.startsWith('-') && a !== '--card')], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, VISUAL_ONLY: names.join(',') },
});

const dir = 'visual-report/results';
const rows = existsSync(dir) ? readdirSync(dir).map((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'))) : [];
rows.sort((a, b) => b.ratio - a.ratio);
const pct = (x) => `${(x * 100).toFixed(2)}%`;
const html = `<!doctype html><meta charset="utf-8"><title>Visual report</title>
<style>body{font-family:Sarabun,system-ui,sans-serif;margin:20px;background:#F3EFE6;color:#1B3B2B}
table{border-collapse:collapse}td,th{border:1px solid #D9D0BE;padding:6px;vertical-align:top;background:#fff}
img{max-width:300px;display:block}.pass{color:#2F7D4A;font-weight:700}.fail{color:#A63E2A;font-weight:700}</style>
<h1>Visual report · ${new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok' })}</h1>
<p>${rows.filter((x) => x.pass).length} / ${rows.length} ผ่าน (เกณฑ์ ≤ 3%)</p>
<table><tr><th>หน้า</th><th>ดีไซน์</th><th>จริง</th><th>diff</th><th>% ต่าง</th></tr>
${rows
  .map(
    (x) => `<tr><td><b>${x.name}</b><br><code>${x.route}</code><br>${x.width}×${x.height}</td>
<td><a href="img/${x.name}.design.png"><img src="img/${x.name}.design.png"></a></td>
<td><a href="img/${x.name}.actual.png"><img src="img/${x.name}.actual.png"></a></td>
<td><a href="img/${x.name}.diff.png"><img src="img/${x.name}.diff.png"></a></td>
<td class="${x.pass ? 'pass' : 'fail'}">${pct(x.ratio)}</td></tr>`,
  )
  .join('\n')}
</table>`;
writeFileSync('visual-report/index.html', html);
console.log(`\nvisual-report/index.html · ${rows.filter((x) => x.pass).length}/${rows.length} pass`);
for (const x of rows) console.log(`${x.pass ? 'PASS' : 'FAIL'} ${pct(x.ratio).padStart(7)}  ${x.name}`);
process.exit(r.status ?? 1);
