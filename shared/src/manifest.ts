// The web app manifest, in one place for both the build (frontend/vite.config.ts → manifest.webmanifest) and the API
// (GET /api/auth/handoff/manifest.webmanifest, the same manifest with a sign-in hand-off in start_url).
//
// Why the hand-off: an app added to the iPhone home screen keeps its own cookies, apart from Safari, so it opened
// signed out and the player had to register again (owner's test, 2026-12-08). While signed in on iPhone Safari the
// page points the manifest at a copy whose start_url carries a short sign-in code (POST /auth/handoff, 2 h); the
// home-screen app opens with it and signs in to the same player (POST /auth/handoff/redeem).
export const WEB_MANIFEST = {
  name: 'Botanic Card Quest',
  short_name: 'ล่าการ์ดพฤกษ์',
  lang: 'th',
  id: '/',
  scope: '/',
  start_url: '/',
  display: 'standalone',
  orientation: 'portrait',
  background_color: '#1B3B2B',
  theme_color: '#1B3B2B',
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
} as const;

/** query parameter of the start_url that carries the hand-off code */
export const HANDOFF_PARAM = 'handoff';

export const TRANSFER_PARAM = 'transfer';

export interface TransferResponse {
  code: string;
  expires_in: number;
}

/** POST /auth/handoff (signed-in player) */
export interface HandoffResponse {
  code: string;
  expires_in: number;
  /** manifest with start_url /?handoff=<code> (link rel=manifest) */
  manifest_url: string;
}
