// i18next with the 3 player languages. Texts come only from public/locales/{th,en,zh}.json.
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import type { Lang, LanguageSettings, PublicSettings } from '@bcq/shared';
import { api } from '@/api/client';
import { queryClient } from '@/app/queryClient';
import { loadChineseFont } from './zhFont';

export const LANGS: Lang[] = ['th', 'en', 'zh'];
export const LANG_TAG: Record<Lang, string> = { th: 'th', en: 'en', zh: 'zh-Hans' };
export const LANG_LABEL: Record<Lang, string> = { th: 'ไทย', en: 'EN', zh: '中文' };

function readCookie(name: string) {
  return document.cookie
    .split('; ')
    .find((c) => c.startsWith(name + '='))
    ?.split('=')[1];
}

const isLang = (x: unknown): x is Lang => x === 'th' || x === 'en' || x === 'zh';
/** the language the player chose with a switcher (or a ?lang= link), remembered on this device */
const PICK_KEY = 'bcq.lang.picked';

function pickedLang(): Lang | null {
  const q = new URLSearchParams(location.search).get('lang');
  if (isLang(q)) return q;
  try {
    const p = localStorage.getItem(PICK_KEY);
    return isLang(p) ? p : null;
  } catch {
    return null;
  }
}

/** the device language when it is one of ours */
function deviceLang(): Lang | null {
  const n = (navigator.language || '').toLowerCase();
  if (n.startsWith('zh')) return 'zh';
  if (n.startsWith('en')) return 'en';
  if (n.startsWith('th')) return 'th';
  return null;
}

/**
 * The page language from settings.languages: a language the player picked wins; else the device language when
 * auto_detect is on (and that language is enabled); else `default`. Without settings (offline first visit) the
 * last used language (cookie `lang`), else the device language, else Thai.
 */
export function chooseLang(picked: Lang | null, device: Lang | null, cfg?: LanguageSettings | null, last?: Lang | null): Lang {
  if (!cfg) return picked ?? last ?? device ?? 'th';
  const enabled = cfg.enabled?.length ? cfg.enabled : LANGS;
  const ok = (l: Lang | null | undefined): l is Lang => l != null && enabled.includes(l);
  if (ok(picked)) return picked;
  if (cfg.auto_detect && ok(device)) return device;
  return ok(cfg.default) ? cfg.default : enabled[0];
}

/** First paint, before the settings arrive: ?lang= / the picked language, else the last used one (cookie), else the device language. */
export function initialLang(): Lang {
  const c = readCookie('lang');
  return chooseLang(pickedLang(), deviceLang(), null, isLang(c) ? c : null);
}

export async function loadLocale(lng: Lang) {
  if (i18n.hasResourceBundle(lng, 'translation')) return;
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const res = await fetch(`${base}/locales/${lng}.json`, { cache: 'no-cache' });
  i18n.addResourceBundle(lng, 'translation', await res.json(), true, true);
}

/** show a language (cookie `lang` = the language the API answers in) */
async function applyLang(lng: Lang) {
  if (lng === 'zh') void loadChineseFont();
  await loadLocale(lng);
  await i18n.changeLanguage(lng);
  document.documentElement.lang = LANG_TAG[lng];
  document.cookie = `lang=${lng}; path=/; max-age=${3600 * 24 * 365}; samesite=lax`;
}

function rememberPick(lng: Lang) {
  try {
    localStorage.setItem(PICK_KEY, lng);
  } catch {
    /* private mode: this visit only */
  }
}

/** the player picked a language (switchers): it wins over settings.languages from now on */
export async function setLang(lng: Lang) {
  rememberPick(lng);
  await applyLang(lng);
}

/** settings.languages → fallback language for missing keys, and the page language unless the player picked one */
async function applyLanguageSettings(cfg: LanguageSettings) {
  if (isLang(cfg.fallback)) {
    i18n.options.fallbackLng = [cfg.fallback];
    await loadLocale(cfg.fallback).catch(() => undefined);
  }
  const lng = chooseLang(pickedLang(), deviceLang(), cfg);
  if (lng !== i18n.language) await applyLang(lng);
}

/** wait this long for GET /settings/public before the first paint (then it is applied when it comes) */
const SETTINGS_WAIT_MS = 1500;

export async function initI18n(): Promise<Lang> {
  // a ?lang= link counts as a pick
  const q = new URLSearchParams(location.search).get('lang');
  if (isLang(q)) rememberPick(q);
  // the public settings the app uses anyway (shared react-query cache)
  const cfg = queryClient
    .fetchQuery({ queryKey: ['settings', 'public'], queryFn: () => api.get<PublicSettings>('/settings/public'), staleTime: 10 * 60_000 })
    .then((s) => s.languages ?? null)
    .catch(() => null);
  const early = await Promise.race([cfg, new Promise<undefined>((r) => setTimeout(() => r(undefined), SETTINGS_WAIT_MS))]);
  const lng = early ? chooseLang(pickedLang(), deviceLang(), early) : initialLang();
  await i18n.use(initReactI18next).init({
    lng,
    fallbackLng: 'th',
    resources: {},
    interpolation: { escapeValue: false },
    returnNull: false,
    react: { useSuspense: false },
  });
  await applyLang(lng);
  if (early) await applyLanguageSettings(early);
  else
    void cfg.then((c) => {
      if (c) return applyLanguageSettings(c);
    });
  return lng;
}

export function currentLang(): Lang {
  const l = i18n.language as Lang;
  return LANGS.includes(l) ? l : 'th';
}

/** Number with thousands separators for the current language. */
export const fmtNum = (n: number, lang: Lang = currentLang()) =>
  new Intl.NumberFormat(lang === 'zh' ? 'zh-Hans' : lang === 'en' ? 'en-US' : 'th-TH').format(n);

/** Date in the player's language (Thai shows the Buddhist year). */
export const fmtDate = (d: Date | string, opts: Intl.DateTimeFormatOptions, lang: Lang = currentLang()) =>
  new Intl.DateTimeFormat(lang === 'zh' ? 'zh-Hans' : lang === 'en' ? 'en-GB' : 'th-TH', {
    timeZone: 'Asia/Bangkok',
    ...opts,
  }).format(new Date(d));

/** Separator between short pieces of text (owner, 2026-12-08: no "·" dots): a space in Thai, a comma in English and
 *  Chinese. joinText drops empty pieces. */
export const textSep = (lang: Lang = currentLang()) => (lang === 'en' ? ', ' : lang === 'zh' ? '，' : ' ');
export const joinText = (parts: (string | null | undefined | false)[], lang: Lang = currentLang()) =>
  parts.filter(Boolean).join(textSep(lang));

export default i18n;
