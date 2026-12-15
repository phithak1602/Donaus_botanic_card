// Settings (/me/settings) — design/screens/Settings.dc.html. Language (i18n + cookie + users.locale), text size,
// high contrast, reduce motion, sound, vibration: applied on this device at once (app/prefs.ts, localStorage) and
// synced to users.prefs (PATCH /me; offline → sent when back online). Terms & privacy → Legal. Delete account
// (DELETE /me) after typing the confirm word; personal data goes, cards and GP are lost (docs/07).
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, Navigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { Lang } from '@bcq/shared';
import { useDeleteMe, usePrefsSync } from '@/api/me';
import { useMe } from '@/api/onboarding';
import { getPrefs, type Prefs } from '@/app/prefs';
import { FIXTURE_MODE } from '@/app/env';
import { R } from '@/app/paths';
import { LANGS, LANG_LABEL, LANG_TAG, currentLang } from '@/i18n';
import { BackButton, PAGE_HEADER_ROW, PAGE_TITLE } from '@/components/PageHeader';
import { buttonGreen, cream, dangerButton, forest, forestA, forestGround, gold, goldDeep, goldRim, goldRimInner, inputField, inputFocusOutline, lineOnCream, mutedOnCream, saleRed, secondaryButton } from '@/theme/themeA';

const INK = forest;
const FONT = "Prompt, 'Noto Sans SC', sans-serif";

/** The three "ก" buttons: normal / large / extra large (app/prefs.ts text_size). */
const SIZES: { v: Prefs['text_size']; key: string; fs: number }[] = [
  { v: 'md', key: 'settings_size_s', fs: 14 },
  { v: 'lg', key: 'settings_size_m', fs: 18 },
  { v: 'xl', key: 'settings_size_l', fs: 22 },
];
type SwitchKey = 'high_contrast' | 'reduce_motion' | 'sound' | 'vibration';
/** design sample (Settings.dc.html state: size m, sound + vibration on), shown in fixture mode only */
const DESIGN: Pick<Prefs, SwitchKey | 'text_size'> = { text_size: 'lg', high_contrast: false, reduce_motion: false, sound: true, vibration: true };

const row: CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, minHeight: 60, padding: '0 14px', borderBottom: `2px solid ${lineOnCream}` };
const lastRow: CSSProperties = { ...row, borderBottom: 'none' };
const seg: CSSProperties = { display: 'flex', gap: 6 };
const segBtn = (on: boolean): CSSProperties => ({ background: on ? gold : cream, border: `2px solid ${on ? goldDeep : lineOnCream}`, boxSizing: 'border-box', borderRadius: 12, fontFamily: FONT, fontWeight: 900, color: INK });
const label: CSSProperties = { flex: 1, fontWeight: 900, fontSize: 19 };
const CARD_R = 24;
const card: CSSProperties = { background: cream, color: INK };

export default function Settings() {
  const { t } = useTranslation();
  const lang = currentLang();
  const me = useMe();
  const { change, changeLang } = usePrefsSync(me.data);
  const del = useDeleteMe();
  const [prefs, setPrefs] = useState(() => (FIXTURE_MODE ? { ...getPrefs(), ...DESIGN } : getPrefs()));
  const [later, setLater] = useState(false);
  const [asking, setAsking] = useState(false);
  const [word, setWord] = useState('');
  const [delErr, setDelErr] = useState(false);
  const [wordFocus, setWordFocus] = useState(false);
  const dialogInput = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!FIXTURE_MODE && me.data) setPrefs(getPrefs());
  }, [me.data]);
  useEffect(() => {
    if (asking) dialogInput.current?.focus();
  }, [asking]);

  if (del.isSuccess) return <Navigate to={R.Main} replace />; // account gone: back to the start page
  if (me.data === null) return <Navigate to={R.Login} replace />;

  const set = (p: Partial<Prefs>) => {
    setPrefs({ ...prefs, ...p });
    void change(p).then((ok) => setLater(!ok));
  };
  const pickLang = (l: Lang) => void changeLang(l).then((ok) => setLater(!ok));

  const sw = (k: SwitchKey) => {
    const on = prefs[k];
    return (
      <button type="button" role="switch" aria-checked={on} aria-label={t(SW_LABEL[k])} onClick={() => set({ [k]: !on })} style={{ position: 'relative', width: 62, height: 36, borderRadius: 999, border: `3px solid ${on ? INK : mutedOnCream}`, background: on ? buttonGreen : lineOnCream, boxSizing: 'border-box', padding: 0, flexShrink: 0 }}>
        <span style={{ position: 'absolute', top: 3, left: on ? 28 : 4, width: 24, height: 24, borderRadius: '50%', background: cream, border: `2px solid ${INK}`, boxSizing: 'border-box' }} />
      </button>
    );
  };

  const confirmWord = t('settings_delete_word');
  const canDelete = word.trim().toLocaleLowerCase() === confirmWord.toLocaleLowerCase() && !del.isPending;
  const closeDialog = () => {
    setAsking(false);
    setWord('');
    setDelErr(false);
    opener.current?.focus();
  };
  const doDelete = () => {
    if (!canDelete) return;
    setDelErr(false);
    del.mutate(undefined, { onError: () => setDelErr(true) });
  };

  return (
    <div lang={LANG_TAG[lang]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', ...forestGround, fontFamily: FONT, color: cream, display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: '16px 16px 26px', gap: 14 }}>
      <div style={PAGE_HEADER_ROW}>
        <BackButton to={R.Profile} />
        <h1 style={PAGE_TITLE}>{t('settings_settings')}</h1>
      </div>

      <div style={goldRim(CARD_R)}>
        <div style={{ ...goldRimInner(CARD_R), ...card }}>
        <div style={row}>
          <span style={label}>{t('settings_language')}</span>
          <div role="group" aria-label={t('settings_language')} style={seg}>
            {LANGS.map((code) => (
              <button key={code} type="button" onClick={() => pickLang(code)} aria-pressed={lang === code} lang={LANG_TAG[code]} style={{ ...segBtn(lang === code), minWidth: 48, height: 48, padding: '0 10px', fontSize: 15 }}>
                {LANG_LABEL[code]}
              </button>
            ))}
          </div>
        </div>
        <div style={row}>
          <span style={label}>{t('settings_text_size')}</span>
          <span role="group" aria-label={t('settings_text_size')} style={seg}>
            {SIZES.map((z) => {
              const on = prefs.text_size === z.v;
              return (
                <button key={z.v} type="button" aria-pressed={on} aria-label={t(z.key)} onClick={() => set({ text_size: z.v })} style={{ ...segBtn(on), height: 48, minWidth: 48, padding: '0 12px', fontSize: z.fs }}>
                  {t('common_a')}
                </button>
              );
            })}
          </span>
        </div>
        <div style={row}>
          <span style={label}>{t('settings_high_contrast')}</span>
          {sw('high_contrast')}
        </div>
        <div style={lastRow}>
          <span style={label}>{t('settings_reduce_motion')}</span>
          {sw('reduce_motion')}
        </div>
        </div>
      </div>

      <div style={goldRim(CARD_R)}>
        <div style={{ ...goldRimInner(CARD_R), ...card }}>
        <div style={row}>
          <span style={label}>{t('common_sound')}</span>
          {sw('sound')}
        </div>
        <div style={lastRow}>
          <span style={label}>{t('common_vibration')}</span>
          {sw('vibration')}
        </div>
        </div>
      </div>

      <div style={goldRim(CARD_R)}>
        <div style={{ ...goldRimInner(CARD_R), ...card }}>
        <Link to="/legal/terms" style={{ display: 'flex', alignItems: 'center', minHeight: 60, padding: '0 14px', borderBottom: `2px solid ${lineOnCream}`, fontWeight: 900, fontSize: 19, color: INK }}>
          {t('settings_terms_privacy')}
          <span aria-hidden="true" style={{ marginLeft: 'auto' }}>
            ›
          </span>
        </Link>
        <button ref={opener} type="button" onClick={() => setAsking(true)} aria-haspopup="dialog" style={{ width: '100%', display: 'flex', alignItems: 'center', minHeight: 60, padding: '0 14px', border: 'none', background: 'transparent', fontFamily: FONT, fontWeight: 900, fontSize: 19, color: saleRed, textAlign: 'left' }}>
          {t('settings_delete_account')}
          <span aria-hidden="true" style={{ marginLeft: 'auto' }}>
            ›
          </span>
        </button>
        </div>
      </div>
      <p style={{ margin: 0, textAlign: 'center', fontWeight: 700, fontSize: 14, color: cream }}>{t('settings_delete_account_cards_and_gp_gone')}</p>
      {later ? (
        <p role="status" style={{ margin: 0, textAlign: 'center', fontWeight: 700, fontSize: 16, color: gold }}>
          {t('settings_sync_later')}
        </p>
      ) : null}

      {asking ? (
        <div
          onKeyDown={(e) => {
            if (e.key === 'Escape') closeDialog();
          }}
          style={{ position: 'absolute', inset: 0, background: forestA(0.75), display: 'flex', alignItems: 'flex-end', padding: 16, boxSizing: 'border-box' }}
        >
          <div role="alertdialog" aria-modal="true" aria-labelledby="del-title" aria-describedby="del-desc" style={{ ...goldRim(26), width: '100%', animation: 'rise .3s ease-out both' }}>
            <div style={{ ...goldRimInner(26), background: cream, color: INK, padding: 20, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 id="del-title" style={{ margin: 0, fontWeight: 900, fontSize: 24, color: saleRed }}>
              {t('settings_delete_q')}
            </h2>
            <p id="del-desc" style={{ margin: 0, fontWeight: 700, fontSize: 17, lineHeight: 1.4 }}>
              {t('settings_delete_account_cards_and_gp_gone')}
            </p>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontWeight: 800, fontSize: 16 }}>
              {t('settings_delete_type')}
              <input
                ref={dialogInput}
                autoComplete="off"
                value={word}
                onChange={(e) => setWord(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') doDelete();
                }}
                onFocus={() => setWordFocus(true)}
                onBlur={() => setWordFocus(false)}
                style={{ ...inputField, ...(wordFocus ? inputFocusOutline : null), height: 52, fontWeight: 800, fontSize: 18 }}
              />
            </label>
            <p role="alert" style={{ margin: 0, minHeight: 26, fontWeight: 700, fontSize: 16, lineHeight: 1.6, color: saleRed }}>
              {delErr ? t('settings_delete_failed') : ''}
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <button type="button" onClick={closeDialog} style={{ ...secondaryButton, height: 56, borderRadius: 18, fontFamily: FONT, fontSize: 18 }}>
                {t('settings_keep')}
              </button>
              <button type="button" disabled={!canDelete} onClick={doDelete} style={{ ...dangerButton, display: 'flex', alignItems: 'center', justifyContent: 'center', height: 56, borderRadius: 18, fontFamily: FONT, fontSize: 18, opacity: canDelete ? 1 : 0.5, cursor: canDelete ? 'pointer' : 'not-allowed' }}>
                {t('settings_delete_now')}
              </button>
            </div>
          </div>
            </div>
          </div>
      ) : null}
    </div>
  );
}

const SW_LABEL: Record<SwitchKey, string> = {
  high_contrast: 'settings_high_contrast',
  reduce_motion: 'settings_reduce_motion',
  sound: 'common_sound',
  vibration: 'common_vibration',
};
