import { defineConfig, loadEnv } from 'vite';
import { WEB_MANIFEST } from '../shared/src/manifest';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const api = env.VITE_DEV_API || 'http://localhost:4000';
  // phones on the LAN (`npm run dev:lan`): camera, gyro and motion only work in a secure context, so serve HTTPS
  // with a self-signed certificate (the phone warns once). Never part of the production build.
  const https = mode === 'lan' || env.VITE_DEV_HTTPS === 'true';
  return {
    plugins: [
      ...(https ? [basicSsl({ name: 'botanic-card-quest-dev' })] : []),
      react(),
      VitePWA({
        // a new version loads by itself on pages with nothing in progress, elsewhere after a tap on "มีเวอร์ชันใหม่" (app/UpdateBar.tsx)
        registerType: 'prompt',
        injectRegister: null,
        includeManifestIcons: false,
        // shared with the API's hand-off copy (shared/src/manifest.ts)
        manifest: { ...WEB_MANIFEST, icons: [...WEB_MANIFEST.icons] },
        workbox: {
          globPatterns: ['**/*.{js,css,html,webp,png,svg,json,woff2}'],
          globIgnores: ['**/noto-sans-sc-*', '**/font-zh-*', '**/lab-*', 'config.js'],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          dontCacheBustURLsMatching: /-[A-Za-z0-9_-]{8}\.\w+$/,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/socket\.io\//, /^\/uploads\//, /^\/admin/, /^\/shop/],
          runtimeCaching: [
            { urlPattern: /\/config\.js$/, handler: 'NetworkFirst', options: { cacheName: 'bcq-config' } },
            {
              urlPattern: /(noto-sans-sc-.*\.woff2|font-zh-.*\.css)$/,
              handler: 'CacheFirst',
              options: { cacheName: 'bcq-fonts-zh', expiration: { maxEntries: 200 } },
            },
            {
              urlPattern: /\/uploads\//,
              handler: 'StaleWhileRevalidate',
              options: { cacheName: 'bcq-uploads', expiration: { maxEntries: 200 } },
            },
          ],
        },
        devOptions: { enabled: false },
      }),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        '@bcq/shared': fileURLToPath(new URL('../shared/src/index.ts', import.meta.url)),
      },
    },
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': { target: api, changeOrigin: false },
        '/uploads': { target: api, changeOrigin: false },
        '/socket.io': { target: api, ws: true, changeOrigin: false },
      },
    },
    build: {
      target: 'es2019',
      sourcemap: false,
      assetsInlineLimit: (file: string) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
      chunkSizeWarningLimit: 1200,
    },
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}'],
    },
  };
});
