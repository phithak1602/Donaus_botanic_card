// Bundles the API into one file: dist/server.js (upload this + ecosystem.config.cjs; .env stays on the server)
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  outfile: 'dist/server.js',
  sourcemap: true,
  external: ['bufferutil', 'utf-8-validate'], // optional native add-ons of ws
  // some ESM-only libraries (node-cron) read import.meta.url; give the CJS bundle a real value
  banner: { js: "const __bcq_import_meta_url = require('node:url').pathToFileURL(__filename).href;" },
  define: { 'import.meta.url': '__bcq_import_meta_url', __BCQ_VERSION__: JSON.stringify(`${pkg.version}+${new Date().toISOString().slice(0, 10)}`) },
  logLevel: 'info',
});
