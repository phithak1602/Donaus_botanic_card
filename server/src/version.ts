declare const __BCQ_VERSION__: string | undefined;
export const VERSION: string = typeof __BCQ_VERSION__ !== 'undefined' ? __BCQ_VERSION__ : 'dev';
