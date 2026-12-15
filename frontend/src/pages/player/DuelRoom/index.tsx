// DuelRoom (/duel/room) — design/screens/DuelRoom.dc.html. Duel a friend:
//   create: room:create → 4-digit code + QR (qr_text = <PUBLIC_BASE_URL>/duel/room?code=NNNN) + expiry, wait;
//           match:start (the friend joined) → /duel/play/:id. room:expired → make a new code.
//   join:   type the code, or scan the friend's QR (camera overlay); ?code=NNNN (opened from that QR) fills the
//           code and the player confirms with "เข้าห้อง" → room:join → /duel/play/:id.
// The design's bottom button "เพื่อนเข้าแล้ว · เริ่ม!" cannot be pressed while waiting (the server starts the
// match the moment the friend joins), so while waiting it shares the room link; it shows the design text when
// the friend has joined (and the page moves on by itself).
// ?tab=create|join is read only in fixture / visual mode.
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { DUEL_C2S, DUEL_S2C, type DuelStatusAck, type DuelStatusEvent, type MatchJoinAck, type MatchStartEvent, type RoomCreatedAck } from '@bcq/shared';
import { P, R } from '@/app/paths';
import { LANG_TAG, currentLang } from '@/i18n';
import { useMe } from '@/api/onboarding';
import { DUEL_FAKE, clockOffset, toLocal, useDuelEvent, useDuelSocket, type DuelClientError } from '@/api/duelSocket';
import { QrImage } from '@/components/QrImage';
import { QrScanner } from '@/components/QrScanner';
import { FONT, Shine, clock, opponentName, shortName, useNow } from '../DuelMatch/ui';
import { BackButton, PAGE_HEADER_ROW, PAGE_TITLE } from '@/components/PageHeader';
import { buttonGreen, cream, creamA, errorTone, forest, forestGround, gold, goldButton, goldDeep, goldRim, goldRimInner, inputField, listRow, primaryButton, purple, qrWhite, secondaryButton } from '@/theme/themeA';

type Tab = 'create' | 'join';
interface Room {
  code: string;
  qr: string;
  /** local ms */
  expiresAt: number;
}

const ERR_KEY: Partial<Record<DuelClientError, string>> = {
  ROOM_NOT_FOUND: 'duel_live_err_room_not_found',
  ROOM_OWN: 'duel_live_err_room_own',
  ROOM_HOST_AWAY: 'duel_live_err_host_away',
  RATE_LIMITED: 'duel_live_err_rate',
  ALREADY_IN_MATCH: 'duel_live_err_in_match',
  VALIDATION: 'duel_live_code_4',
  TIMEOUT: 'duel_live_offline',
  OFFLINE: 'duel_live_offline',
};

const bigButton = (enabled: boolean): CSSProperties => ({
  ...primaryButton,
  position: 'relative',
  overflow: 'hidden',
  marginTop: 'auto',
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  height: 68,
  fontFamily: FONT,
  fontSize: 24,
  animation: enabled ? 'pulse 1.6s ease-in-out infinite' : 'none',
  opacity: enabled ? 1 : 0.6,
  cursor: enabled ? 'pointer' : 'default',
  padding: 0,
});

/** a 4-digit room code from a scanned QR (the room link) or plain digits */
export function roomCodeFrom(text: string): string | null {
  const s = text.trim();
  try {
    const u = new URL(s);
    const c = u.searchParams.get('code');
    if (u.pathname.replace(/\/+$/, '').endsWith('/duel/room') && c && /^\d{4}$/.test(c)) return c;
    return null;
  } catch {
    return /^\d{4}$/.test(s) ? s : null;
  }
}

export default function DuelRoom() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const lang = currentLang();
  const me = useMe();
  const { conn, emit } = useDuelSocket();
  const now = useNow(1000);

  const codeParam = params.get('code');
  const tabParam = DUEL_FAKE ? params.get('tab') : null;
  const [tab, setTab] = useState<Tab>(tabParam === 'join' || (codeParam && /^\d{4}$/.test(codeParam)) ? 'join' : 'create');
  const [room, setRoom] = useState<Room | null>(null);
  const [expired, setExpired] = useState(false);
  const [friend, setFriend] = useState<MatchStartEvent | null>(null);
  const [code, setCode] = useState(codeParam && /^\d{4}$/.test(codeParam) ? codeParam : '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [scan, setScan] = useState(false);
  const [codeFocus, setCodeFocus] = useState(false);
  const [shared, setShared] = useState(false);
  const roomRef = useRef<Room | null>(null);
  const gone = useRef(false);
  const joinRef = useRef<HTMLButtonElement>(null);

  const goMatch = useCallback(
    (id: number) => {
      if (gone.current) return;
      gone.current = true;
      nav(P.duel(id), { replace: true });
    },
    [nav],
  );

  const showErr = useCallback(
    (e: DuelClientError, matchId?: number) => {
      if (e === 'NO_SESSION') return nav(R.Login, { replace: true });
      if (e === 'ALREADY_IN_MATCH' && matchId) return goMatch(matchId);
      setErr(t(ERR_KEY[e] ?? 'duel_live_err_generic'));
    },
    [nav, goMatch, t],
  );

  const putRoom = (r: Room | null) => {
    roomRef.current = r;
    setRoom(r);
  };

  /** reuse my waiting room (another tab / a reload) or make one */
  const opening = useRef(false);
  const openRoom = useCallback(async () => {
    if (opening.current) return;
    opening.current = true;
    try {
      await openRoomNow();
    } finally {
      opening.current = false;
    }
  }, [emit, goMatch, showErr]);
  const openRoomNow = async () => {
    setErr(null);
    setExpired(false);
    const st = await emit<DuelStatusAck>(DUEL_C2S.status, {});
    if (st.ok && st.active?.kind === 'match') return goMatch(st.active.match_id);
    // expiry on this phone's clock, shifted by the server clock (server_now) so a wrong phone clock does not matter
    if (st.ok && st.active?.kind === 'room') {
      const { room_code, qr_text, expires_at } = st.active;
      return putRoom({ code: room_code, qr: qr_text, expiresAt: toLocal(expires_at, clockOffset(st.server_now)) ?? Date.now() });
    }
    const r = await emit<RoomCreatedAck>(DUEL_C2S.roomCreate, {});
    if (!r.ok) return showErr(r.error, r.match_id);
    putRoom({ code: r.room_code, qr: r.qr_text, expiresAt: toLocal(r.expires_at, clockOffset(r.server_now)) ?? Date.now() });
  };

  const closeRoom = useCallback(() => {
    if (roomRef.current && !gone.current) void emit(DUEL_C2S.roomLeave, {});
    putRoom(null);
  }, [emit]);

  // create tab ↔ room; leaving the page or the tab drops the waiting room
  useEffect(() => {
    if (conn === 'no_session') nav(R.Login, { replace: true });
    if (conn !== 'connected') return;
    if (tab === 'create' && !roomRef.current && !expired) void openRoom();
  }, [conn, tab]);
  // deferred so React's dev-mode remount (StrictMode) keeps the room
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      setTimeout(() => {
        if (!mounted.current) closeRoom();
      }, 0);
    };
  }, []);

  useDuelEvent<MatchStartEvent>(DUEL_S2C.start, (e) => {
    setFriend(e);
    // the host sees who joined for a moment; the joiner moves on at once
    setTimeout(() => goMatch(e.match_id), tab === 'create' ? 900 : 0);
  });
  useDuelEvent<DuelStatusEvent>(DUEL_S2C.status, (e) => {
    if (e.active?.kind === 'match') {
      const id = e.active.match_id;
      setTimeout(() => goMatch(id), 1500);
      return;
    }
    if (opening.current || !roomRef.current) return;
    if (e.active?.kind === 'room') {
      const { room_code, qr_text, expires_at } = e.active;
      if (room_code !== roomRef.current.code) putRoom({ code: room_code, qr: qr_text, expiresAt: toLocal(expires_at, clockOffset(e.server_now)) ?? Date.now() });
      return;
    }
    putRoom(null);
    setExpired(true);
  });
  useDuelEvent<{ code: DuelClientError; match_id?: number }>(DUEL_S2C.error, (e) => showErr(e.code, e.match_id));
  useDuelEvent<{ room_code: string }>(DUEL_S2C.roomExpired, (e) => {
    if (roomRef.current?.code !== e.room_code) return;
    putRoom(null);
    setExpired(true);
  });

  const pickTab = (next: Tab) => {
    if (next === tab) return;
    setErr(null);
    if (next === 'join') closeRoom();
    setExpired(false);
    setTab(next);
  };

  const join = async (c = code) => {
    if (busy) return;
    if (!/^\d{4}$/.test(c)) return setErr(t('duel_live_code_4'));
    setBusy(true);
    setErr(null);
    const r = await emit<MatchJoinAck>(DUEL_C2S.roomJoin, { room_code: c });
    setBusy(false);
    if (r.ok) goMatch(r.match_id);
    else showErr(r.error, r.match_id);
  };

  const share = async () => {
    if (!room) return;
    const text = t('duel_live_share_text', { code: room.code });
    try {
      if (navigator.share) {
        await navigator.share({ title: t('duelroom_duel_a_friend'), text, url: room.qr });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${room.qr}`);
      setShared(true);
      setTimeout(() => setShared(false), 2500);
    } catch {
      /* share sheet closed */
    }
  };

  const myInit = shortName(me.data?.nickname);
  const tabStyle = (on: boolean): CSSProperties => ({ flex: 1, minWidth: 0, height: 52, borderRadius: 14, border: `3px solid ${gold}`, boxShadow: `0 3px 0 ${goldDeep}`, boxSizing: 'border-box', background: on ? buttonGreen : cream, fontFamily: FONT, fontWeight: 800, fontSize: 18, color: on ? cream : forest, cursor: 'pointer' });
  const circle = (bg: string): CSSProperties => ({ width: 78, height: 78, borderRadius: '50%', background: bg, border: `4px solid ${gold}`, boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 22, flexShrink: 0, overflow: 'hidden', whiteSpace: 'nowrap' });
  const errLine = (
    <p role={err ? 'alert' : undefined} style={{ margin: 0, minHeight: 26, textAlign: 'center', fontWeight: 700, fontSize: 16, color: errorTone }}>
      {err}
    </p>
  );
  const left = room ? room.expiresAt - now : 0;

  return (
    <div lang={LANG_TAG[lang]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', ...forestGround, fontFamily: FONT, color: cream, display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', padding: '16px 16px 26px', gap: 14 }}>
      <div style={PAGE_HEADER_ROW}>
        <BackButton onClick={() => nav(R.DuelLobby)} />
        <h1 style={PAGE_TITLE}>{t('duelroom_duel_a_friend')}</h1>
      </div>
      <div role="tablist" style={{ display: 'flex', gap: 8 }}>
        <button type="button" role="tab" aria-selected={tab === 'create'} onClick={() => pickTab('create')} style={tabStyle(tab === 'create')}>
          {t('duelroom_create_room')}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'join'} onClick={() => pickTab('join')} style={tabStyle(tab === 'join')}>
          {t('duelroom_enter_code')}
        </button>
      </div>

      {tab === 'create' && (
        <>
          {expired ? (
            <div role="alert" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: '40px 0' }}>
              <p style={{ margin: 0, fontWeight: 800, fontSize: 22, textAlign: 'center' }}>{t('duel_live_room_expired')}</p>
              <button type="button" onClick={() => void openRoom()} style={{ ...goldButton, padding: '0 24px', fontFamily: FONT, fontSize: 20, cursor: 'pointer' }}>
                {t('duel_live_new_code')}
              </button>
            </div>
          ) : (
            <>
              <div role="img" aria-label={room ? t('duel_live_room_code_aria', { code: room.code }) : t('duel_live_loading')} style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
                {(room?.code ?? '––––').split('').map((d, i) => (
                  <span key={`${room?.code}-${i}`} aria-hidden="true" style={{ ...listRow, width: 62, height: 78, borderRadius: 18, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 44, animation: `pop .4s cubic-bezier(.3,1.6,.5,1) ${(i * 0.08).toFixed(2)}s both` }}>
                    {d}
                  </span>
                ))}
              </div>
              <div style={{ ...goldRim(26), alignSelf: 'center', width: 180, height: 180 }}>
                <div style={{ ...goldRimInner(26), width: '100%', height: '100%', background: qrWhite, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <div data-visual-mask="" style={{ width: 140, height: 140 }}>
                    {room && <QrImage value={room.qr} size={140} alt={t('duelroom_room_qr')} dark={forest} light={qrWhite} />}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 18 }}>
                <span aria-hidden="true" style={{ ...circle(buttonGreen), color: cream }}>
                  {myInit}
                </span>
                <span aria-hidden="true" style={{ fontWeight: 800, fontSize: 26, color: gold, animation: 'clash 1.2s ease-in-out infinite' }}>
                  VS
                </span>
                <span aria-hidden="true" style={{ ...circle(friend ? purple : 'transparent'), position: 'relative', overflow: 'visible', border: friend ? `4px solid ${gold}` : `4px dashed ${creamA(0.85)}`, fontSize: friend ? 22 : 30, color: friend ? forest : creamA(0.85) }}>
                  {!friend && <span aria-hidden="true" style={{ position: 'absolute', inset: -4, borderRadius: '50%', border: `4px solid ${gold}`, animation: 'ping 1.4s ease-out infinite' }} />}
                  {friend ? shortName(opponentName(friend.opponent, t)) : '?'}
                </span>
              </div>
              <p role="status" style={{ margin: 0, textAlign: 'center', fontWeight: 700, fontSize: 18, color: cream }}>
                {friend ? t('duelroom_friend_joined_start') : t('duelroom_waiting_for_friend')}
              </p>
              {room && !friend && (
                <p data-visual-mask="" style={{ margin: '-8px 0 0', textAlign: 'center', fontWeight: 700, fontSize: 16, color: creamA(0.85), fontVariantNumeric: 'tabular-nums' }}>
                  {t('duel_live_room_expires', { time: clock(left) })}
                </p>
              )}
              {errLine}
              <button type="button" disabled={!room && !friend} onClick={() => (friend ? goMatch(friend.match_id) : void share())} style={bigButton(!!room || !!friend)}>
                <Shine />
                {friend ? t('duelroom_friend_joined_start') : shared ? t('duel_live_copied') : t('duel_live_share')}
              </button>
            </>
          )}
        </>
      )}

      {tab === 'join' && (
        <>
          <label htmlFor="room-code" style={{ fontWeight: 800, fontSize: 20, textAlign: 'center' }}>
            {t('duelroom_type_code')}
          </label>
          <input
            id="room-code"
            inputMode="numeric"
            maxLength={4}
            autoComplete="off"
            placeholder="0000"
            value={code}
            aria-invalid={!!err}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 4);
              setCode(v);
              setErr(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void join();
            }}
            onFocus={() => setCodeFocus(true)}
            onBlur={() => setCodeFocus(false)}
            style={{ ...inputField, alignSelf: 'center', width: 240, height: 84, borderRadius: 22, textAlign: 'center', letterSpacing: 18, paddingLeft: 18, fontFamily: FONT, fontWeight: 800, fontSize: 44, ...(codeFocus ? { outline: `3px solid ${gold}`, outlineOffset: 0 } : null) }}
          />
          <button type="button" onClick={() => setScan(true)} style={{ alignSelf: 'center', minHeight: 48, padding: '0 8px', border: 'none', background: 'transparent', fontFamily: FONT, fontWeight: 800, fontSize: 17, color: gold, textDecoration: 'underline', cursor: 'pointer' }}>
            {t('duelroom_scan_instead')}
          </button>
          {errLine}
          <button
            ref={joinRef}
            type="button"
            disabled={busy}
            onClick={() => void join()}
            style={{ ...primaryButton, marginTop: 'auto', display: 'flex', justifyContent: 'center', alignItems: 'center', height: 66, fontFamily: FONT, fontSize: 24, padding: 0, cursor: 'pointer', opacity: busy ? 0.7 : 1 }}
          >
            {code.length === 4 && codeParam === code ? t('duel_live_join_code', { code }) : t('duelroom_join')}
          </button>
        </>
      )}

      {scan && (
        <div role="dialog" aria-modal="true" aria-label={t('duel_live_scan_title')} style={{ position: 'fixed', inset: 0, zIndex: 30, background: forest, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 20, fontFamily: FONT }}>
          <p style={{ margin: 0, fontWeight: 800, fontSize: 20, color: cream, textAlign: 'center' }}>{t('duel_live_scan_title')}</p>
          <div style={{ ...goldRim(24), width: 300, maxWidth: '100%', aspectRatio: '1' }}>
            <div style={{ ...goldRimInner(24), position: 'relative', width: '100%', height: '100%', background: forest }}>
              <QrScanner
                onResult={(text) => {
                  const c = roomCodeFrom(text);
                  if (!c) return setErr(t('duel_live_scan_bad'));
                  setScan(false);
                  setCode(c);
                  setErr(null);
                  void join(c);
                }}
                onError={() => undefined}
              />
            </div>
          </div>
          {err && (
            <p role="alert" style={{ margin: 0, fontWeight: 700, fontSize: 16, color: errorTone, textAlign: 'center' }}>
              {err}
            </p>
          )}
          <button type="button" onClick={() => setScan(false)} style={{ ...secondaryButton, padding: '0 28px', fontFamily: FONT, fontSize: 19, cursor: 'pointer' }}>
            {t('duel_live_close')}
          </button>
        </div>
      )}
    </div>
  );
}
