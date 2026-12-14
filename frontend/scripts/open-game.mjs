// Open one mini game in the Game Lab (no backend needed):
//   npm run game -w frontend -- pipes
//   npm run game -w frontend -- pipes --mode hard --lang en --seed 7
//   npm run game -w frontend -- butterfly_ar --lan      (HTTPS on the LAN, for a phone: camera / gyro need it)
// If the Vite dev server already runs on the port, only the browser is opened; otherwise Vite is started here
// (Ctrl+C stops it). With no game (or an unknown one) it lists the games.
import { spawn } from 'node:child_process';
import { readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 5173;
const MODES = ['easy', 'medium', 'hard'];
const LANGS = ['th', 'en', 'zh'];

const games = readdirSync(join(WEB, 'src', 'games'), { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith('_') && existsSync(join(WEB, 'src', 'games', d.name, 'index.ts')))
  .map((d) => d.name)
  .sort();

function usage(msg) {
  if (msg) console.error(`\n${msg}\n`);
  console.log('ใช้: npm run game -w frontend -- <เกม> [--mode easy|medium|hard] [--lang th|en|zh] [--seed N] [--lan]');
  console.log(`เกม: ${games.join(', ')}`);
  process.exit(msg ? 1 : 0);
}

const args = process.argv.slice(2);
const opt = { mode: 'medium', lang: 'th', seed: null, lan: false };
let game = null;
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  const value = () => {
    const v = args[++i];
    if (v == null || v.startsWith('--')) usage(`${a} ต้องมีค่า`);
    return v;
  };
  if (a === '--mode') opt.mode = value();
  else if (a === '--lang') opt.lang = value();
  else if (a === '--seed') opt.seed = value();
  else if (a === '--lan') opt.lan = true;
  else if (a === '--help' || a === '-h') usage();
  else if (a.startsWith('--')) usage(`ไม่รู้จักตัวเลือก ${a}`);
  else game = a;
}
if (!game) usage();
if (!games.includes(game)) usage(`ไม่มีเกม "${game}"`);
if (!MODES.includes(opt.mode)) usage(`--mode ต้องเป็น ${MODES.join(' / ')}`);
if (!LANGS.includes(opt.lang)) usage(`--lang ต้องเป็น ${LANGS.join(' / ')}`);
if (opt.seed != null && !/^\d+$/.test(opt.seed)) usage('--seed ต้องเป็นตัวเลข');

const query = new URLSearchParams({ mode: opt.mode, lang: opt.lang, ...(opt.seed != null ? { seed: opt.seed } : {}) });
const path = `/lab/${game}?${query}`;
const scheme = opt.lan ? 'https' : 'http';

/** IPv4 addresses of this machine on the LAN (for the phone) */
function lanAddresses() {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .map((n) => n.address);
}

function portInUse(port) {
  return new Promise((resolve) => {
    const s = net.connect({ port, host: '127.0.0.1' });
    s.once('connect', () => (s.destroy(), resolve(true)));
    s.once('error', () => resolve(false));
  });
}

function openBrowser(url) {
  // Windows: the URL is quoted, or cmd reads the & of the query as a command separator
  const [cmd, cmdArgs] =
    process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', `"${url}"`]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, cmdArgs, { stdio: 'ignore', detached: true, windowsVerbatimArguments: process.platform === 'win32' }).unref();
}

function printPhoneUrls() {
  if (!opt.lan) return;
  const ips = lanAddresses();
  if (!ips.length) return console.log('ไม่พบ IP ในวงแลน: ตรวจว่าเครื่องต่อ Wi-Fi/LAN อยู่');
  console.log('เปิดบนมือถือ (วง Wi-Fi เดียวกัน · ครั้งแรกมือถือเตือนเรื่องใบรับรอง ให้กดดำเนินการต่อ):');
  for (const ip of ips) console.log(`  ${scheme}://${ip}:${PORT}${path}`);
}

if (await portInUse(PORT)) {
  const url = `${scheme}://localhost:${PORT}${path}`;
  console.log(`dev server ทำงานอยู่แล้วที่พอร์ต ${PORT} → เปิด ${url}`);
  if (opt.lan) console.log('(ถ้าตัวที่เปิดอยู่ไม่ได้รันด้วย --lan / dev:lan ให้ปิดแล้วสั่งใหม่ มือถือจะเข้าไม่ได้)');
  else console.log('(ถ้าตัวที่เปิดอยู่รันด้วย dev:lan ให้ใช้ --lan เพื่อเปิดแบบ https)');
  openBrowser(url);
  printPhoneUrls();
} else {
  const require = createRequire(join(WEB, 'package.json'));
  const viteBin = join(dirname(require.resolve('vite/package.json')), 'bin', 'vite.js');
  const viteArgs = [viteBin, '--port', String(PORT), '--strictPort', '--open', path, ...(opt.lan ? ['--host', '--mode', 'lan'] : [])];
  console.log(`เริ่ม Vite แล้วเปิด ${scheme}://localhost:${PORT}${path} (กด Ctrl+C เพื่อหยุด)`);
  printPhoneUrls();
  const child = spawn(process.execPath, viteArgs, { cwd: WEB, stdio: 'inherit' });
  const stop = () => child.kill('SIGINT');
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  child.on('exit', (code) => process.exit(code ?? 0));
}
