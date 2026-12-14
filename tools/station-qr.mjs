// Station QR codes as PNG files + a print page (owner, 2026-12-08). The codes are fixed (stuck at the stations for
// good), the same as the server's (backend/src/modules/checkins/qr.ts + shared/src/rules/checkin.ts):
//   BCQ:S:<id>:<first 16 base64url chars of HMAC-SHA256(stations.qr_secret, "S<id>")>
// They change only when a station's qr_secret is rotated (admin "เปลี่ยนรหัส QR").
// Reads the database named in backend/.env (read only). Writes qr-test/fixed/station-NN.png + index.html, and
// station-qr-all.pdf: every station on one A4 page with where it is (greenhouse + the station's plant), drawn by the
// Chromium of Playwright (the dev dependency of the e2e tests) so the Thai text uses the machine's fonts.
// The admin page AdminQRPrint prints the same codes for staff; this is the developer's shortcut.
//
//   node tools/station-qr.mjs
//   node tools/station-qr.mjs --out <folder>
import { createHmac } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import QRCode from 'qrcode';
import { chromium } from '@playwright/test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: resolve(root, 'backend/.env'), quiet: true });

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const db = await mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME,
  charset: 'utf8mb4',
});
const [stations] = await db.query(
  `SELECT s.id, s.house_name_th, s.house_name_en, s.house_name_zh, s.qr_secret, s.active,
          (SELECT p.name_th FROM season_stations ss JOIN plants p ON p.id = ss.plant_id
            WHERE ss.station_id = s.id ORDER BY ss.season_id DESC LIMIT 1) AS plant_th
     FROM stations s ORDER BY s.id`,
);
await db.end();

const sign = (secret, id) => createHmac('sha256', secret).update(`S${id}`).digest('base64url').slice(0, 16);
const codeOf = (s) => `BCQ:S:${s.id}:${sign(s.qr_secret, Number(s.id))}`;

const out = resolve(root, arg('--out') ?? 'qr-test', 'fixed');
mkdirSync(out, { recursive: true });
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const cards = [];
for (const s of stations) {
  const file = `station-${String(s.id).padStart(2, '0')}.png`;
  const text = codeOf(s);
  await QRCode.toFile(resolve(out, file), text, { width: 600, margin: 3, errorCorrectionLevel: 'M', color: { dark: '#0E2419', light: '#FFFFFF' } });
  cards.push(`<figure class="card${s.active ? '' : ' off'}">
  <div class="no">สถานี ${s.id}</div>
  <img src="${file}" alt="QR สถานี ${s.id}">
  <figcaption><b>โรงเรือน${esc(s.house_name_th)}</b><span>${esc(s.house_name_en ?? '')}${s.house_name_zh ? ' / ' + esc(s.house_name_zh) : ''}</span>${s.active ? '' : '<em>ปิดอยู่ในระบบ: สแกนแล้วจะขึ้นว่าปิด</em>'}<code>${esc(text)}</code></figcaption>
</figure>`);
  console.log(`${file}  ${text}${s.active ? '' : '  (station closed)'}`);
}

writeFileSync(
  resolve(out, 'index.html'),
  `<!DOCTYPE html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>QR สถานี (ถาวร)</title>
<style>
  body { margin: 0; padding: 24px; font-family: Prompt, 'Noto Sans Thai', 'Noto Sans SC', sans-serif; background: #F7F2E6; color: #1B3B2B; }
  header { max-width: 1000px; margin: 0 auto 20px; }
  h1 { margin: 0 0 6px; font-size: 28px; }
  header p { margin: 0; font-size: 16px; }
  .grid { max-width: 1000px; margin: 0 auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 20px; }
  .card { margin: 0; padding: 16px; background: #FFFFFF; border: 3px solid #1B3B2B; border-radius: 20px; text-align: center; break-inside: avoid; }
  .card.off { opacity: .6; }
  .no { display: inline-block; padding: 4px 16px; border-radius: 999px; background: #E8C95A; border: 3px solid #1B3B2B; font-weight: 900; font-size: 22px; }
  .card img { display: block; width: 100%; max-width: 280px; margin: 10px auto; }
  figcaption { display: flex; flex-direction: column; gap: 4px; font-size: 16px; }
  figcaption b { font-size: 20px; }
  figcaption em { color: #C8553D; font-style: normal; font-weight: 700; }
  code { font-size: 11px; color: #55685C; word-break: break-all; }
  @media print { body { background: #FFFFFF; padding: 0; } header p.screen { display: none; } .grid { grid-template-columns: repeat(2, 1fr); gap: 12px; } }
</style></head>
<body>
<header>
  <h1>QR สถานี (ใช้ได้ถาวร)</h1>
  <p>สแกนด้วยปุ่มสแกนในแอป (ไม่ใช่แอปกล้องของมือถือ)<br>รหัสเปลี่ยนเฉพาะเมื่อกด "เปลี่ยนรหัส QR" ในหลังบ้าน ฐานข้อมูล ${esc(process.env.DB_NAME)}</p>
  <p class="screen">สร้างใหม่: <code>node tools/station-qr.mjs</code></p>
</header>
<main class="grid">
${cards.join('\n')}
</main>
</body></html>
`,
);
// ── one A4 page with every station (owner, 2026-12-08: "one PDF page with all the QR codes and where each one is") ──
const tiles = [];
for (const s of stations) {
  const svg = await QRCode.toString(codeOf(s), { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0E2419', light: '#FFFFFF' } });
  tiles.push(`<div class="t${s.active ? '' : ' off'}">
  <div class="qr">${svg}</div>
  <div class="tx">
    <div class="no">สถานี ${s.id}</div>
    <div class="house">โรงเรือน${esc(s.house_name_th)}</div>
    ${s.house_name_en ? `<div class="en">${esc(s.house_name_en)} greenhouse</div>` : ''}
    ${s.plant_th ? `<div class="plant">พืชประจำสถานี: ${esc(s.plant_th)}</div>` : ''}
    ${s.active ? '' : '<div class="closed">ปิดอยู่ในระบบ</div>'}
  </div>
</div>`);
}
const sheet = `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>QR สถานี (ถาวร)</title><style>
  @page { size: A4; margin: 8mm 10mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Prompt, 'Leelawadee UI', 'Noto Sans Thai', Tahoma, sans-serif; color: #1B3B2B; }
  h1 { margin: 0; font-size: 20pt; }
  .sub { margin: 1mm 0 4mm; font-size: 10pt; color: #55685C; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; grid-auto-rows: 47mm; gap: 2.5mm; }
  .t { display: flex; align-items: center; gap: 4mm; padding: 3mm; border: 0.6mm dashed #9DB39F; border-radius: 4mm; }
  .t.off { opacity: .55; }
  .qr { flex: none; width: 41mm; height: 41mm; }
  .qr svg { width: 100%; height: 100%; display: block; }
  .tx { display: flex; flex-direction: column; gap: 1mm; min-width: 0; }
  .no { font-size: 20pt; font-weight: 800; line-height: 1; }
  .house { font-size: 12.5pt; font-weight: 700; line-height: 1.25; }
  .en { font-size: 9pt; color: #55685C; }
  .plant { font-size: 9.5pt; line-height: 1.3; }
  .closed { font-size: 9pt; font-weight: 700; color: #C8553D; }
</style></head><body>
<h1>QR เช็กอินสถานี Botanic Card Quest</h1>
<div class="sub">ใช้ได้ถาวร ติดที่ทางเข้าโรงเรือนตามชื่อข้าง QR สแกนด้วยปุ่มสแกนในแอปเท่านั้น<br>รหัสจะเปลี่ยนเมื่อกด "เปลี่ยนรหัส QR" ในหลังบ้าน แล้วต้องพิมพ์ใหม่</div>
<div class="grid">${tiles.join('\n')}</div>
</body></html>`;
writeFileSync(resolve(out, 'sheet.html'), sheet);
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setContent(sheet, { waitUntil: 'load' });
  await page.pdf({ path: resolve(out, 'station-qr-all.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
} finally {
  await browser.close();
}

console.log(`\n${stations.length} fixed codes → ${out} (station-qr-all.pdf: all on one A4 page)`);
