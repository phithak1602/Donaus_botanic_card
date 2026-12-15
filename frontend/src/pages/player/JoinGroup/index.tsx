// JoinGroup (/join) — design/screens/JoinGroup.dc.html. A member scans the invite QR (`<origin>/join?code=XXXXXX`)
// or types the 6-character code → GET /groups/by-code → group card → Join:
//   signed in  → POST /groups/:id/join → Tutorial
//   new player → Register (flow.join, no payment) which joins after creating the player
// Code that does not work (wrong / expired / full / phone already in another group today) → ErrGroupCode.
// The design's "ต้นแบบ: ถ้ารหัสใช้ไม่ได้" link is not built (docs/11 A): GROUP_CODE_INVALID leads there.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import type { GroupByCode, Mode } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { R } from '@/app/paths';
import { setFlow } from '@/app/flow';
import { VISUAL_MODE } from '@/app/env';
import { LANG_TAG, currentLang } from '@/i18n';
import { groupByCode, joinGroup, useMe } from '@/api/onboarding';
import { isApiError } from '@/api/client';
import { QrScanner } from '@/components/QrScanner';
import { CODE_LEN, clean, codeFromQr } from './code';
import { DemoSlot } from '@/demo';
import { PAGE_TITLE } from '@/components/PageHeader';
import { buttonGreen, cream, creamA, errorTone, forest, forestGround, gold, goldA, goldPill, goldRim, goldRimInner, inputField, mutedOnCream, primaryButton } from '@/theme/themeA';

const STARS: Record<Mode, string> = { easy: '★☆☆', medium: '★★☆', hard: '★★★' };
const MODE_KEY: Record<Mode, string> = { easy: 'common_easy', medium: 'common_medium', hard: 'common_hard' };

/** Short name for the avatar circle: the first word of the nickname (Thai has no spaces: Intl.Segmenter). */
function shortName(name: string): string {
  const n = name.trim();
  if (!n) return '?';
  try {
    const Seg = (Intl as any).Segmenter;
    if (Seg) {
      for (const s of new Seg(undefined, { granularity: 'word' }).segment(n)) if (s.isWordLike) return Array.from(s.segment as string).slice(0, 4).join('');
    }
  } catch {
    /* no Segmenter */
  }
  return Array.from(n).slice(0, 2).join('');
}

export default function JoinGroup() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const me = useMe();
  const [code, setCode] = useState(() => clean(params.get('code') ?? ''));
  const [group, setGroup] = useState<(GroupByCode & { code: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [codeFocus, setCodeFocus] = useState(false);
  const [err, setErr] = useState<'run_active' | 'other' | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lookedUp = useRef('');

  const fail = useCallback(
    (e: unknown) => {
      if (isApiError(e, 'OFFLINE')) return nav('/err/offline');
      if (isApiError(e, 'GROUP_CODE_INVALID') || isApiError(e, 'GROUP_FULL') || isApiError(e, 'GROUP_OTHER_TODAY') || isApiError(e, 'GROUP_NOT_FOUND'))
        return nav(R.ErrGroupCode);
      if (isApiError(e, 'RUN_ALREADY_ACTIVE')) return setErr('run_active');
      setErr('other');
    },
    [nav],
  );

  const lookup = useCallback(
    async (c: string) => {
      if (c.length !== CODE_LEN) return null;
      if (group?.code === c) return group;
      lookedUp.current = c;
      setBusy(true);
      setErr(null);
      try {
        const g = { ...(await groupByCode(c)), code: c };
        if (lookedUp.current === c) setGroup(g);
        return g;
      } catch (e) {
        if (lookedUp.current === c) fail(e);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [group, fail],
  );

  // a full code (typed, pasted, from ?code= or a scan) is looked up right away
  useEffect(() => {
    if (code.length === CODE_LEN) {
      if (lookedUp.current !== code) void lookup(code);
    } else {
      lookedUp.current = '';
      setGroup(null);
    }
  }, [code, lookup]);

  async function onJoin() {
    if (busy) return;
    if (code.length !== CODE_LEN) {
      inputRef.current?.focus();
      return;
    }
    const g = await lookup(code);
    if (!g) return;
    const join = { groupId: g.id, code: g.code, kind: g.kind, mode: g.mode, name: g.name };
    if (!me.data) {
      setFlow({ join, kind: g.kind, mode: g.mode, groupName: g.name });
      nav(R.Register);
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await joinGroup(g.id, g.code);
      setFlow({ join: undefined });
      await qc.invalidateQueries({ queryKey: ['run'] });
      nav(R.Tutorial);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  const scanning = !VISUAL_MODE && !group && code.length !== CODE_LEN;
  const lang = currentLang();

  return (
    <div lang={LANG_TAG[lang]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', ...forestGround, fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: cream, display: 'flex', flexDirection: 'column', padding: '16px 16px 26px', gap: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 48 }}>
        <Link to={R.Main} aria-label={t('common_back_2')} style={{ ...goldPill, width: 48, height: 48, flexShrink: 0, borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', color: forest }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        <h1 style={PAGE_TITLE}>{t('common_join_team')}</h1>
      </div>

      <div style={goldRim(26)}>
      <div style={{ ...goldRimInner(26), position: 'relative', height: 292, background: forest, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <img src={IMG.bg_rainforest} alt="" aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.55 }} />
        {/* camera behind the frame; without a camera the picture stays and the code field below is the way in */}
        <QrScanner
          enabled={scanning}
          paused={busy}
          fallback={null}
          onResult={(text) => {
            const c = codeFromQr(text);
            if (c) setCode(c);
            else nav(R.ErrGroupCode);
          }}
        />
        <div style={{ position: 'relative', width: 196, height: 196, animation: 'corner 1.6s ease-in-out infinite' }}>
          <span aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, width: 44, height: 44, borderLeft: `7px solid ${gold}`, borderTop: `7px solid ${gold}`, borderRadius: '14px 0 0 0' }} />
          <span aria-hidden="true" style={{ position: 'absolute', right: 0, top: 0, width: 44, height: 44, borderRight: `7px solid ${gold}`, borderTop: `7px solid ${gold}`, borderRadius: '0 14px 0 0' }} />
          <span aria-hidden="true" style={{ position: 'absolute', left: 0, bottom: 0, width: 44, height: 44, borderLeft: `7px solid ${gold}`, borderBottom: `7px solid ${gold}`, borderRadius: '0 0 0 14px' }} />
          <span aria-hidden="true" style={{ position: 'absolute', right: 0, bottom: 0, width: 44, height: 44, borderRight: `7px solid ${gold}`, borderBottom: `7px solid ${gold}`, borderRadius: '0 0 14px 0' }} />
          <span aria-hidden="true" style={{ position: 'absolute', left: '10%', right: '10%', height: 4, borderRadius: 4, background: gold, boxShadow: `0 0 14px 4px ${goldA(0.7)}`, animation: 'scan 2.2s ease-in-out infinite' }} />
        </div>
        <span style={{ position: 'absolute', bottom: 8, left: '50%', transform: 'translateX(-50%)', whiteSpace: 'nowrap', ...goldPill, borderRadius: 999, padding: '4px 16px', fontWeight: 800, fontSize: 18, color: forest }}>
          {t('joingroup_scan_invite_qr')}
        </span>
      </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 700, fontSize: 17, lineHeight: '27px', color: cream }}>
        <span style={{ flex: 1, height: 3, borderRadius: 2, background: creamA(0.35) }} />
        {t('joingroup_or_enter_code')}
        <span style={{ flex: 1, height: 3, borderRadius: 2, background: creamA(0.35) }} />
      </div>
      <label htmlFor="code" style={{ position: 'absolute', left: -9999 }}>
        {t('joingroup_team_code')}
      </label>
      <input
        ref={inputRef}
        id="code"
        value={code}
        onChange={(e) => setCode(clean(e.target.value))}
        onKeyDown={(e) => e.key === 'Enter' && void onJoin()}
        maxLength={CODE_LEN}
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        onFocus={() => setCodeFocus(true)}
        onBlur={() => setCodeFocus(false)}
        aria-busy={busy}
        style={{ ...inputField, height: 66, borderRadius: 20, textAlign: 'center', fontWeight: 800, fontSize: 32, letterSpacing: 10, fontFamily: 'Prompt, sans-serif', padding: '1px 2px', minWidth: 0, ...(codeFocus ? { outline: `3px solid ${gold}`, outlineOffset: 0 } : null) }}
      />

      {group ? (
        <div style={goldRim(24)}>
          <div aria-live="polite" style={{ ...goldRimInner(24), background: cream, color: forest, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 12, animation: 'rise__JoinGroup .6s cubic-bezier(.3, 1.4, .5, 1) .3s both' }}>
            <span style={{ display: 'flex' }} aria-hidden="true">
              <span style={{ width: 40, height: 40, borderRadius: '50%', background: buttonGreen, border: `3px solid ${cream}`, color: cream, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 14, flexShrink: 0, boxSizing: 'border-box' }}>
                {shortName(group.host_nickname)}
              </span>
              {group.seats_used > 1 ? (
                <span style={{ width: 40, height: 40, borderRadius: '50%', background: gold, border: `3px solid ${cream}`, marginLeft: -12, color: forest, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 13, flexShrink: 0, boxSizing: 'border-box' }}>
                  +{group.seats_used - 1}
                </span>
              ) : null}
            </span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 22, lineHeight: '34px', overflowWrap: 'anywhere' }}>{group.name}</div>
              <div style={{ fontWeight: 700, fontSize: 16, lineHeight: '26px', color: mutedOnCream }}>
                {t('joingroup_mode_seats_n', { stars: STARS[group.mode], mode: t(MODE_KEY[group.mode]), used: group.seats_used, seats: group.seats })}
              </div>
            </div>
            <span style={{ background: gold, color: forest, borderRadius: 999, padding: '4px 14px', fontWeight: 800, fontSize: 17, animation: 'wiggle__JoinGroup 1.4s ease-in-out infinite', whiteSpace: 'nowrap' }}>
              {t('joingroup_free')}
            </span>
          </div>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => (err === 'run_active' ? nav(R.MapScreen) : void onJoin())}
        disabled={busy}
        aria-busy={busy}
        style={{ ...primaryButton, padding: 0, fontFamily: "Prompt, 'Noto Sans SC', sans-serif", position: 'relative', overflow: 'hidden', marginTop: 'auto', display: 'flex', justifyContent: 'center', alignItems: 'center', height: 68, borderRadius: 22, fontSize: 26, animation: 'pulse 1.6s ease-in-out infinite', opacity: busy ? 0.8 : 1 }}
      >
        <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, width: '40%', background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent)', animation: 'shine 2.6s ease-in-out infinite' }} />
        {err === 'run_active' ? t('common_back_to_map') : t('joingroup_join')}
      </button>
      {/* the design's 38 px slot under the button (its prototype link) holds the error line */}
      <p role="alert" style={{ alignSelf: 'center', minHeight: 38, margin: 0, display: 'flex', alignItems: 'center', textAlign: 'center', fontWeight: 800, fontSize: 16, color: errorTone }}>
        {err === 'run_active' ? t('joingroup_err_run_active') : err ? t('statusscreen_something_went_wrong') : null}
      </p>
      <DemoSlot page="join" style={{ position: 'relative' }} />
    </div>
  );
}
