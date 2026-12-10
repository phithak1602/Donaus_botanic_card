// GroupHost (/group/:groupId) — design/screens/GroupHost.dc.html. The team leader / teacher sees the join code,
// the invite QR (`<origin>/join?code=<code>`), seats used, the group average (04 §6) and every member's progress.
// GET /groups/:id refreshes every 10 s (useGroup). Empty seats show "waiting for QR scan".
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { GroupMemberView, Mode } from '@bcq/shared';
import { useCurrentRun, useGroup } from '@/api/onboarding';
import { usePublicSettings } from '@/api/settings';
import { isApiError } from '@/api/client';
import { QrImage } from '@/components/QrImage';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { BackButton, PAGE_HEADER_ROW, PAGE_TITLE } from '@/components/PageHeader';

const MODE_KEY: Record<Mode, string> = { easy: 'common_easy', medium: 'common_medium_2', hard: 'common_hard' };
const DOTS = ['#E8C95A', '#BFE3B4', '#E8B4C8', '#5FA8D3'];
const STATIONS = 10;

/** First letter of a nickname for the avatar (skips Thai leading vowels เ แ โ ใ ไ). */
function initial(name: string): string {
  for (const ch of Array.from(name.trim())) if (/[\p{L}\p{N}]/u.test(ch) && !/[เ-ไ]/.test(ch)) return ch.toUpperCase();
  return Array.from(name.trim())[0] ?? '?';
}
/** 481902 → "481 902" (6-character code in two halves, as on the design) */
const spaced = (c: string) => (c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c);

/** ▮▮▮▮▮▮▮▯▯▯ 7/10 — drawn as boxes (the ▮▯ glyphs are not in Prompt and differ per phone font) */
function Progress({ done }: { done: number }) {
  const cells = [];
  for (let i = 0; i < STATIONS; i++)
    cells.push(
      i < done ? (
        <span key={i} style={{ width: 7, height: 12, background: 'currentColor', flexShrink: 0 }} />
      ) : (
        <span key={i} style={{ width: 6, height: 12, boxSizing: 'border-box', border: '1px solid currentColor', marginRight: 1, flexShrink: 0 }} />
      ),
    );
  return (
    <>
      <span aria-hidden="true" style={{ display: 'flex', gap: 2, alignItems: 'center' }}>
        {cells}
      </span>
      <span style={{ marginLeft: 3 }}>
        {done}/{STATIONS}
      </span>
    </>
  );
}

interface Row {
  key: string;
  init: string;
  name: string;
  done: number | null;
  score: string;
  dot: string;
  empty: boolean;
}

export default function GroupHost() {
  const { t } = useTranslation();
  // open 24 hours (settings.park_hours.always_open): the code lasts until midnight, not until the park closes
  const allDay = usePublicSettings().data?.park_hours?.always_open ?? false;
  const nav = useNavigate();
  const { groupId } = useParams();
  const id = Number(groupId);
  const q = useGroup(Number.isFinite(id) && id > 0 ? id : null);
  const run = useCurrentRun();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!(Number.isFinite(id) && id > 0)) nav('/404', { replace: true });
  }, [id, nav]);
  useEffect(() => {
    const e = q.error;
    if (!e) return;
    if (isApiError(e, 'GROUP_NOT_FOUND') || isApiError(e, 'NOT_FOUND') || (isApiError(e) && (e.status === 404 || e.status === 403))) nav('/404', { replace: true });
    else if (isApiError(e, 'NO_SESSION')) nav('/login', { replace: true });
  }, [q.error, nav]);

  const g = q.data;
  const back = run.data?.run?.status === 'active' || run.data?.run?.status === 'completed' ? '/map' : '/';
  const inviteUrl = g ? `${location.origin}/join?code=${encodeURIComponent(g.join_code)}` : '';

  const rows: Row[] = [];
  if (g) {
    g.members.forEach((m: GroupMemberView, i) =>
      rows.push({
        key: 'm' + m.user_id,
        init: initial(m.nickname),
        name: m.is_host ? t('grouphost_leader_n', { name: m.nickname }) : m.nickname,
        done: Math.min(STATIONS, Math.max(0, m.stations_done)),
        score: fmtNum(m.run_score),
        dot: DOTS[i % DOTS.length],
        empty: false,
      }),
    );
    const free = Math.max(0, g.seats - Math.max(g.seats_used, g.members.length));
    for (let i = 0; i < free; i++) rows.push({ key: 'e' + i, init: '+', name: t('grouphost_empty_seat'), done: null, score: '', dot: '#3A5446', empty: true });
  }

  async function share() {
    if (!g) return;
    const data = { title: g.name, text: `${t('common_join_team')} ${g.name} ${spaced(g.join_code)}`, url: inviteUrl };
    try {
      if (navigator.share) {
        await navigator.share(data);
        return;
      }
    } catch (e) {
      if ((e as Error)?.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* no clipboard: the code and QR are on screen */
    }
  }

  return (
    <div lang={LANG_TAG[currentLang()]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', background: '#1B3B2B', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: '16px 16px 26px', gap: 12 }}>
      <div style={PAGE_HEADER_ROW}>
        <BackButton to={back} />
        <h1 style={{ ...PAGE_TITLE, overflowWrap: 'anywhere' }}>{g?.name ?? ' '}</h1>
        {g ? (
          <span style={{ height: 38, padding: '0 12px', borderRadius: 999, background: '#E8C95A', color: '#1B3B2B', border: '3px solid #0E2419', display: 'inline-flex', alignItems: 'center', fontWeight: 900, fontSize: 15, whiteSpace: 'nowrap', flexShrink: 0 }}>
            {t(MODE_KEY[g.mode])}
          </span>
        ) : null}
      </div>

      <div style={{ display: 'flex', gap: 12, alignItems: 'stretch' }}>
        <div style={{ flex: 1, minWidth: 0, borderRadius: 22, background: '#FFFDF8', color: '#1B3B2B', border: '3px solid #0E2419', boxShadow: '0 5px 0 #0E2419', padding: 12, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontWeight: 800, fontSize: 15, color: '#55685C' }}>{t('grouphost_group_code')}</span>
          <span style={{ fontWeight: 900, fontSize: 34, lineHeight: 1.25, letterSpacing: 3, whiteSpace: 'nowrap' }} aria-live="polite">
            {g ? spaced(g.join_code) : ' '}
          </span>
          <span style={{ fontWeight: 800, fontSize: 14, color: '#55685C' }}>{t(allDay ? 'grouphost_expires_at_midnight' : 'grouphost_expires_when_the_garden_closes')}</span>
        </div>
        <div style={{ width: 120, flexShrink: 0, borderRadius: 22, background: '#FFFDF8', border: '3px solid #0E2419', boxShadow: '0 5px 0 #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {g ? <QrImage value={inviteUrl} size={92} alt={t('grouphost_group_invite_qr')} dark="#1B3B2B" light="#FFFDF8" /> : <span style={{ width: 92, height: 92 }} />}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div style={{ borderRadius: 20, background: 'rgba(247, 242, 230, 0.12)', border: '3px solid #0E2419', padding: 10, textAlign: 'center' }}>
          <div style={{ fontWeight: 900, fontSize: 30, lineHeight: 1.15 }}>{g ? `${g.seats_used}/${g.seats}` : '–'}</div>
          <div style={{ fontWeight: 800, fontSize: 14, color: '#CFE0D2' }}>{t('grouphost_seats')}</div>
        </div>
        <div style={{ borderRadius: 20, background: '#E8C95A', color: '#1B3B2B', border: '3px solid #0E2419', padding: 10, textAlign: 'center', animation: 'pulse 2s ease-in-out infinite' }}>
          <div style={{ fontWeight: 900, fontSize: 30, lineHeight: 1.15 }}>{g ? fmtNum(Math.round(g.average)) : '–'}</div>
          <div style={{ fontWeight: 800, fontSize: 14 }}>{t('grouphost_avg_score')}</div>
        </div>
      </div>

      <ul style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6, listStyle: 'none', margin: 0, padding: 0 }}>
        {rows.map((m, i) => (
          <li key={m.key} style={{ display: 'flex', alignItems: 'center', gap: 10, height: 54, padding: '0 12px', borderRadius: 16, background: m.empty ? 'transparent' : '#FFFDF8', color: m.empty ? '#CFE0D2' : '#1B3B2B', border: '3px solid #0E2419', animation: `rise .4s ease-out ${(0.1 + Math.min(i, 12) * 0.08).toFixed(2)}s both` }}>
            <span aria-hidden="true" style={{ width: 38, height: 38, flexShrink: 0, borderRadius: '50%', background: m.dot, border: '2px solid #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 15, color: '#1B3B2B' }}>
              {m.empty ? (
                <svg width="11" height="11" viewBox="0 0 11 11" aria-hidden="true">
                  <path d="M0 5.5h11M5.5 0v11" stroke="#1B3B2B" strokeWidth="1.6" />
                </svg>
              ) : (
                m.init
              )}
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontWeight: 900, fontSize: 17, lineHeight: '32px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name}</span>
              <span style={{ display: 'flex', gap: 2, marginTop: 1, whiteSpace: 'nowrap', alignItems: 'center', lineHeight: '19px' }}>
                {m.done == null ? t('grouphost_waiting_for_qr_scan') : <Progress done={m.done} />}
              </span>
            </span>
            <span style={{ fontWeight: 900, fontSize: 16, whiteSpace: 'nowrap' }}>{m.score}</span>
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={() => void share()}
        disabled={!g}
        style={{ boxSizing: 'content-box', padding: 0, fontFamily: "Prompt, 'Noto Sans SC', sans-serif", position: 'relative', overflow: 'hidden', marginTop: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', height: 62, borderRadius: 22, background: '#2F7D4A', border: '3px solid #0E2419', boxShadow: '0 7px 0 #0E2419', color: '#FFFFFF', fontWeight: 900, fontSize: 22, textShadow: '0 2px 0 #1B5A33', animation: 'pulse 1.6s ease-in-out infinite' }}
      >
        <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, width: '40%', background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent)', animation: 'shine 2.6s ease-in-out infinite' }} />
        <span role="status">{copied ? t('grouphost_copied') : t('grouphost_share_invite')}</span>
      </button>
    </div>
  );
}
