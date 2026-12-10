// Values from public/config.js (editable on the server without a rebuild).
export interface RuntimeConfig {
  apiBase: string;
  socketUrl: string;
  socketPath: string;
  assetsBase: string;
  uploadsBase: string;
}

declare global {
  interface Window {
    __BCQ_CONFIG__?: Partial<RuntimeConfig>;
  }
}

const defaults: RuntimeConfig = {
  apiBase: '/api',
  socketUrl: '',
  socketPath: '/socket.io',
  assetsBase: '/assets',
  uploadsBase: '/uploads',
};

export function runtimeConfig(): RuntimeConfig {
  return { ...defaults, ...(typeof window !== 'undefined' ? window.__BCQ_CONFIG__ : {}) };
}
