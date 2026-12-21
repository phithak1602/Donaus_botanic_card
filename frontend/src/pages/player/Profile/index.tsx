// Profile (/me) — design/screens/Profile.dc.html. Game name (edit → PATCH /me, server nickname filter), team of the
// newest run, stats (GET /me/stats: runs, species held/in season, duels W-L), the 2 newest runs (GET /me/runs:
// ★ = difficulty, date, team/school, run score), comfort switches (large text, bright sunlight, sound, family mode:
// applied at once, synced to users.prefs), links to RunHistory / Settings, log out.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, Navigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { checkNickname, type MyRunItem } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { useMyRuns, useMyStats, usePrefsSync } from '@/api/me';
import { useLogout, useMe, useUpdateMe } from '@/api/onboarding';
import { getPrefs, type Prefs } from '@/app/prefs';
import { FIXTURE_MODE } from '@/app/env';
import { R } from '@/app/paths';
import { IMG } from '@/assets/manifest';
import { TabBar } from '@/components/TabBar';
import { HomeButton } from '@/components/HomeButton';
import { PAGE_HEADER_ROW, PAGE_TITLE } from '@/components/PageHeader';
import {
  buttonGreen,
  cream,
  creamA,
  dangerButton,
  forest,
  forestGround,
  gold,
  goldDeep,
  goldPill,
  goldRim,
  goldRimInner,
  iconTile,
  inputField,
  inputFocusOutline,
  leaf,
  lime,
  lineOnCream,
  listRow,
  mutedOnCream,
  purple,
  saleRed,
} from '@/theme/themeA';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { KIND_KEY, MODE_KEY, STARS, runDay } from './format';
import { SwitchPlayer } from './SwitchPlayer';
import { TransferDevice } from './TransferDevice';
import ChangePin from './ChangePin';

const INK = forest;
const FONT = "Prompt, 'Noto Sans SC', sans-serif";
const RECENT_H = 47;
const PANEL_R = 24;

type ToggleKey = 'big' | 'sun_mode' | 'sound' | 'family_mode';
const TOGGLES: [ToggleKey, string][] = [
  ['big', 'profile_large_text'],
  ['sun_mode', 'profile_bright_sunlight'],
  ['sound', 'common_sound'],
  ['family_mode', 'profile_family_mode'],
];
/** design sample (Profile.dc.html state), shown in fixture mode without touching this device's settings */
const DESIGN_TOGGLES: Record<ToggleKey, boolean> = { big: false, sun_mode: true, sound: true, family_mode: false };
const togglesOf = (p: Prefs): Record<ToggleKey, boolean> => ({
  big: p.text_size !== 'md',
  sun_mode: p.sun_mode,
  sound: p.sound,
  family_mode: p.family_mode,
});

const NICK_ERR: Record<string, string> = {
  NICKNAME_EMPTY: 'purchase_err_nickname_empty',
  NICKNAME_LONG: 'purchase_err_nickname_long',
  NICKNAME_BAD: 'purchase_err_nickname_bad',
  NICKNAME_NOT_ALLOWED: 'purchase_err_nickname_bad',
};

export default function Profile() {
  const { t } = useTranslation();
  const lang = currentLang();
  const me = useMe();
  const stats = useMyStats();
  const runs = useMyRuns();
  const update = useUpdateMe();
  const logout = useLogout();
  const { change } = usePrefsSync(me.data);

  const [toggles, setToggles] = useState(() => (FIXTURE_MODE ? DESIGN_TOGGLES : togglesOf(getPrefs())));
  useEffect(() => {
    if (!FIXTURE_MODE && me.data) setToggles(togglesOf(getPrefs()));
  }, [me.data]);

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [nameMsg, setNameMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [sheet, setSheet] = useState<'switch' | 'transfer' | 'pin' | null>(null);
  const [nameFocus, setNameFocus] = useState(false);

  if (logout.isSuccess) return <Navigate to={R.Main} replace />;
  if (me.data === null) return <Navigate to={R.Login} replace />;

  const flip = (k: ToggleKey) => {
    const on = !toggles[k];
    setToggles({ ...toggles, [k]: on });
    void change(k === 'big' ? { text_size: on ? 'lg' : 'md' } : { [k]: on });
  };

  const toggleEdit = async () => {
    if (!editing) {
      setName(me.data?.nickname ?? '');
      setNameMsg(null);
      setEditing(true);
      requestAnimationFrame(() => input.current?.focus());
      return;
    }
    const c = checkNickname(name);
    if (!c.ok) return setNameMsg({ ok: false, text: t(NICK_ERR[c.code]) });
    if (c.value === me.data?.nickname) return setEditing(false);
    try {
      await update.mutateAsync({ nickname: c.value });
      setEditing(false);
      setNameMsg({ ok: true, text: t('profile_name_saved') });
    } catch (e) {
      setNameMsg({ ok: false, text: t(isApiError(e) && NICK_ERR[e.code] ? NICK_ERR[e.code] : 'profile_name_failed') });
    }
  };

  const s = stats.data;
  const statTiles = [
    { v: s ? fmtNum(s.runs) : '–', label: t('common_runs'), delay: '0s' },
    {
      v: s ? t('me_cards_n', { owned: fmtNum(s.cards.owned), total: fmtNum(s.cards.total) }) : '–',
      label: t('common_cards'),
      delay: '.08s',
    },
    {
      v: s ? t('me_duel_wl', { won: fmtNum(s.duels.won), lost: fmtNum(s.duels.lost) }) : '–',
      label: t('common_duel'),
      delay: '.16s',
    },
  ];
  const recent = runs.data?.items.slice(0, 2) ?? [];
  const menuRow: CSSProperties = {
    minHeight: 60,
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '0 14px',
    color: INK,
    textDecoration: 'none',
    fontWeight: 800,
    fontSize: 17,
    borderBottom: `2px solid ${lineOnCream}`,
  };
  const menuButton: CSSProperties = {
    ...menuRow,
    width: '100%',
    background: 'none',
    border: 'none',
    borderBottom: `2px solid ${lineOnCream}`,
    fontFamily: FONT,
    textAlign: 'left',
    cursor: 'pointer',
  };
  const nickname = me.data?.nickname ?? '';

  return (
    <div
      lang={LANG_TAG[lang]}
      style={{
        width: '100%',
        maxWidth: 480,
        margin: '0 auto',
        minHeight: '100dvh',
        boxSizing: 'border-box',
        ...forestGround,
        fontFamily: FONT,
        color: cream,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div style={{ padding: '16px 16px 16px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={PAGE_HEADER_ROW}>
          <HomeButton />
          <span style={PAGE_TITLE}>{t('tabbar_me')}</span>
        </div>
        <div style={goldRim(PANEL_R)}>
          <div
            style={{
              ...goldRimInner(PANEL_R),
              position: 'relative',
              background: cream,
              color: INK,
              padding: 16,
              display: 'flex',
              alignItems: 'center',
              gap: 14,
            }}
          >
            <div style={{ position: 'relative', width: 92, height: 92, flexShrink: 0 }}>
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  inset: -6,
                  borderRadius: '50%',
                  border: `4px dashed ${goldDeep}`,
                  animation: 'spin 8s linear infinite',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: '50%',
                  background: lime,
                  border: `3px solid ${INK}`,
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: 'center',
                }}
              >
                <img
                  src={IMG.mascot_pruk}
                  alt=""
                  style={{
                    width: 80,
                    height: 92,
                    objectFit: 'cover',
                    objectPosition: 'top',
                    animation: 'bob__Profile 2.4s ease-in-out infinite',
                  }}
                />
              </span>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              {editing ? (
                <input
                  ref={input}
                  aria-label={t('profile_game_name')}
                  value={name}
                  maxLength={20}
                  onChange={(e) => setName(e.target.value)}
                  onFocus={() => setNameFocus(true)}
                  onBlur={() => setNameFocus(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void toggleEdit();
                    if (e.key === 'Escape') setEditing(false);
                  }}
                  style={{
                    ...inputField,
                    ...(nameFocus ? inputFocusOutline : null),
                    width: '100%',
                    minWidth: 0,
                    height: 52,
                    fontWeight: 800,
                    fontSize: 20,
                  }}
                />
              ) : (
                <h1 style={{ margin: 0, fontWeight: 800, fontSize: 24, lineHeight: 1.3, overflowWrap: 'anywhere' }}>
                  {me.data?.nickname ?? ''}
                </h1>
              )}
              {s?.group_name ? (
                <div style={{ fontWeight: 700, fontSize: 15, color: mutedOnCream, overflowWrap: 'anywhere' }}>
                  {s.group_name}
                </div>
              ) : null}
              {nameMsg ? (
                <div
                  role={nameMsg.ok ? 'status' : 'alert'}
                  style={{ fontWeight: 700, fontSize: 15, color: nameMsg.ok ? buttonGreen : saleRed }}
                >
                  {nameMsg.text}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              aria-label={t(editing ? 'profile_save' : 'profile_edit_profile')}
              aria-pressed={editing}
              disabled={update.isPending}
              onClick={() => void toggleEdit()}
              style={{
                width: 48,
                height: 48,
                borderRadius: 14,
                border: `3px solid ${goldDeep}`,
                background: gold,
                boxShadow: `0 3px 0 ${goldDeep}`,
                boxSizing: 'border-box',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
                flexShrink: 0,
              }}
            >
              {editing ? (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke={INK}
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 12l5 5 9-10" />
                </svg>
              ) : (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke={INK}
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" />
                </svg>
              )}
            </button>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
          {statTiles.map((x) => (
            <div
              key={x.label}
              style={{
                ...goldPill,
                color: INK,
                borderRadius: 18,
                padding: '10px 4px',
                textAlign: 'center',
                animation: `rise__Profile .45s ease-out ${x.delay} both`,
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 26, lineHeight: 1.2, fontVariantNumeric: 'tabular-nums' }}>
                {x.v}
              </div>
              <div style={{ fontWeight: 700, fontSize: 14, lineHeight: '22px', color: mutedOnCream }}>{x.label}</div>
            </div>
          ))}
        </div>

        <div
          data-testid="me-recent"
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: runs.data && recent.length > 0 ? 'flex-start' : 'center',
            gap: 8,
            minHeight: RECENT_H * 2 + 8,
          }}
        >
          {runs.data ? (
            recent.length > 0 ? (
              recent.map((r) => <RecentRun key={r.id} r={r} />)
            ) : (
              <p
                style={{ margin: 0, fontWeight: 700, fontSize: 16, lineHeight: 1.6, color: cream, textAlign: 'center' }}
              >
                {t('profile_no_runs')}
              </p>
            )
          ) : runs.isError ? (
            <p
              role="alert"
              style={{ margin: 0, fontWeight: 700, fontSize: 16, lineHeight: 1.6, color: cream, textAlign: 'center' }}
            >
              {t('profile_load_failed')}
            </p>
          ) : (
            [0, 1].map((i) => (
              <span
                key={i}
                aria-hidden="true"
                className="bcq-skeleton"
                style={{ height: RECENT_H, boxSizing: 'border-box', borderRadius: 20, background: creamA(0.6) }}
              />
            ))
          )}
        </div>

        <div style={goldRim(PANEL_R)}>
          <div
            style={{
              ...goldRimInner(PANEL_R),
              background: cream,
              color: INK,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {TOGGLES.map(([k, label], i) => {
              const on = toggles[k];
              return (
                <div
                  key={k}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    minHeight: 60,
                    padding: '0 14px',
                    borderBottom: i < 3 ? `2px solid ${lineOnCream}` : 'none',
                  }}
                >
                  <span style={{ flex: 1, fontWeight: 800, fontSize: 17 }}>{t(label)}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={t(label)}
                    onClick={() => flip(k)}
                    style={{
                      position: 'relative',
                      width: 62,
                      height: 48,
                      flexShrink: 0,
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                    }}
                  >
                    <span
                      style={{
                        position: 'absolute',
                        left: 0,
                        right: 0,
                        top: 6,
                        height: 36,
                        borderRadius: 999,
                        border: `3px solid ${on ? INK : mutedOnCream}`,
                        background: on ? buttonGreen : lineOnCream,
                        boxSizing: 'border-box',
                      }}
                    >
                      <span
                        style={{
                          position: 'absolute',
                          top: 3,
                          left: on ? 28 : 4,
                          width: 24,
                          height: 24,
                          borderRadius: '50%',
                          background: cream,
                          border: `2px solid ${INK}`,
                          boxSizing: 'border-box',
                          transition: 'left .2s',
                        }}
                      />
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* menu (owner, 2026-12-09): the links sit in a card like the switches above, log out is its own red button */}
        <nav aria-label={t('tabbar_me')} style={goldRim(PANEL_R)}>
          <div
            style={{
              ...goldRimInner(PANEL_R),
              background: cream,
              color: INK,
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <Link to={R.RunHistory} data-testid="me-run-history" style={menuRow}>
              <MenuIcon color={gold} d="M12 7v5l3 2M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4 4v4h4" />
              <span style={{ flex: 1 }}>{t('profile_runs_receipts')}</span>
              <Chevron />
            </Link>
            <Link to={`${R.Tutorial}?from=me`} data-testid="me-how-to-play" style={menuRow}>
              <MenuIcon
                color={lime}
                d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5h.01"
              />
              <span style={{ flex: 1 }}>{t('profile_how_to_play')}</span>
              <Chevron />
            </Link>
            <Link to={`${R.MapScreen}?tour=1`} data-testid="me-map-tour" style={menuRow}>
              <MenuIcon color={leaf} d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" />
              <span style={{ flex: 1 }}>{t('profile_map_tour')}</span>
              <Chevron />
            </Link>
            <button type="button" data-testid="me-switch-player" onClick={() => setSheet('switch')} style={menuButton}>
              <MenuIcon color={purple} d="M16 3l4 4-4 4M20 7H8M8 21l-4-4 4-4M4 17h12" />
              <span style={{ flex: 1 }}>{t('profile_switch_player')}</span>
              <Chevron />
            </button>
            <button type="button" data-testid="me-transfer" onClick={() => setSheet('transfer')} style={menuButton}>
              <MenuIcon
                color={gold}
                d="M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM9 7h2v2H9zM13 7h2v2h-2zM9 11h2v2H9zM13 11h2v2h-2zM11 18h2"
              />
              <span style={{ flex: 1 }}>{t('profile_transfer')}</span>
              <Chevron />
            </button>
            <button type="button" data-testid="me-change-pin" onClick={() => setSheet('pin')} style={menuButton}>
              <MenuIcon color={leaf} d="M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5zM12 15v2" />
              <span style={{ flex: 1 }}>{t('profile_change_pin')}</span>
              <Chevron />
            </button>
            <Link to={R.Settings} data-testid="me-settings" style={{ ...menuRow, borderBottom: 'none' }}>
              <MenuIcon
                color={lime}
                d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
              />
              <span style={{ flex: 1 }}>{t('profile_menu_settings')}</span>
              <Chevron />
            </Link>
          </div>
        </nav>
        <button
          type="button"
          data-testid="me-logout"
          disabled={logout.isPending}
          onClick={() => logout.mutate()}
          style={{
            ...dangerButton,
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            fontFamily: FONT,
            fontSize: 18,
            cursor: 'pointer',
            opacity: logout.isPending ? 0.6 : 1,
          }}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11" />
          </svg>
          {t('profile_logout')}
        </button>
      </div>
      <div style={{ flex: 1 }} />
      <TabBar active="me" />
      {sheet === 'switch' && <SwitchPlayer nickname={nickname} onClose={() => setSheet(null)} />}
      {sheet === 'transfer' && <TransferDevice nickname={nickname} onClose={() => setSheet(null)} />}
      {sheet === 'pin' && <ChangePin hasPin={me.data?.has_pin !== false} onClose={() => setSheet(null)} />}
    </div>
  );
}

function MenuIcon({ d, color }: { d: string; color: string }) {
  return (
    <span aria-hidden="true" style={iconTile(color)}>
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={d} />
      </svg>
    </span>
  );
}

function Chevron() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke={mutedOnCream}
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}

function RecentRun({ r }: { r: MyRunItem }) {
  const { t } = useTranslation();
  const lang = currentLang();
  const day = runDay(r.play_date, t, lang);
  const when = r.kind === 'solo' ? day : t('me_when_kind', { when: day, kind: t(KIND_KEY[r.kind]) });
  return (
    <div style={{ ...listRow, display: 'flex', alignItems: 'center', gap: 10, height: RECENT_H, padding: '8px 12px' }}>
      <span
        role="img"
        aria-label={t('me_mode_aria', { mode: t(MODE_KEY[r.mode]) })}
        style={{ fontSize: 15, lineHeight: '25px', color: buttonGreen }}
      >
        {STARS[r.mode]}
      </span>
      <span style={{ flex: 1, fontWeight: 800, fontSize: 16, lineHeight: '25px' }}>{when}</span>
      <span style={{ fontWeight: 800, fontSize: 18, lineHeight: '25px', fontVariantNumeric: 'tabular-nums' }}>
        {fmtNum(r.run_score)}
      </span>
    </div>
  );
}
