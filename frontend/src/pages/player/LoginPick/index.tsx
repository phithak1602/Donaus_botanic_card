// LoginPick (/login/pick) · design: handoff/design/screens/LoginPick.dc.html (docs/04 §7.1).
// Several players on one phone (children may use a parent's number): pick one → POST /auth/select-player →
// /map if that player's run is still active, else /start/mode · "+ add a player" → Mode → Register (no new OTP).
import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import type { PlayerChoice } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { GameImage } from '@/components/GameImage';
import { PlayerChoiceList } from '@/components/PlayerChoiceList';
import { R } from '@/app/paths';
import { setFlow } from '@/app/flow';
import { LANG_TAG, currentLang } from '@/i18n';
import { useFixtures } from '@/api/client';
import { useSelectPlayer, verifyOtp } from '@/api/onboarding';
import { errorKey, goAfterSignIn, PICK_KEY } from '../Login/signin';

const FONT = "Prompt, 'Noto Sans SC', sans-serif";

interface Pick {
  phone: string;
  players: PlayerChoice[];
  can_add: boolean;
}

function readPick(): Pick | null {
  try {
    const p = JSON.parse(sessionStorage.getItem(PICK_KEY) || 'null') as Pick | null;
    return p?.players?.length ? p : null;
  } catch {
    return null;
  }
}

export default function LoginPick() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const select = useSelectPlayer();
  const demo = useFixtures();
  const [pick, setPick] = useState<Pick | null>(readPick);
  const [error, setError] = useState('');

  // ?fixture=design without a stored pick: ask the fixture API for the design's 3 players
  useEffect(() => {
    if (pick || !demo) return;
    void verifyOtp({ phone: '0812344521', code: '482100', intent: 'login' }).then((r) => {
      if (r.kind === 'choose') setPick({ phone: '0812344521', players: r.players, can_add: r.can_add });
    });
  }, [pick, demo]);

  if (!pick) return demo ? null : <Navigate to={R.Login} replace />;

  async function choose(p: PlayerChoice) {
    setError('');
    try {
      await select.mutateAsync(p.id);
      sessionStorage.removeItem(PICK_KEY);
      await goAfterSignIn(qc, nav);
    } catch (e) {
      setError(t(errorKey(e)));
    }
  }

  function addPlayer() {
    setFlow({ phoneVerified: pick!.phone });
    nav(R.Mode);
  }

  return (
    <div
      lang={LANG_TAG[currentLang()]}
      style={{
        width: '100%',
        maxWidth: 480,
        margin: '0 auto',
        minHeight: '100dvh',
        boxSizing: 'border-box',
        background: '#F7F2E6',
        fontFamily: FONT,
        color: '#1B3B2B',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
        padding: '16px 16px 24px',
        gap: 14,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Link
          to={R.Login}
          aria-label={t('common_back')}
          style={{
            width: 50,
            height: 50,
            flexShrink: 0,
            borderRadius: 16,
            background: '#FFFDF8',
            border: '3px solid #1B3B2B',
            boxSizing: 'border-box',
            boxShadow: '0 4px 0 #1B3B2B',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#1B3B2B',
          }}
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        <span style={{ fontWeight: 800, fontSize: 16, color: '#55685C' }}>
          {t('loginpick_title_n', { count: pick.players.length })}
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10 }}>
        <GameImage
          src={IMG.mascot_pruk}
          alt=""
          style={{ height: 110, objectFit: 'contain', animation: 'bob 2.4s ease-in-out infinite' }}
        />
        <div
          style={{
            position: 'relative',
            flex: 1,
            background: '#FFFDF8',
            border: '3px solid #1B3B2B',
            borderRadius: 22,
            padding: '12px 14px',
            marginBottom: 20,
            boxShadow: '0 5px 0 #1B3B2B',
          }}
        >
          <h1 style={{ margin: 0, fontWeight: 900, fontSize: 26, lineHeight: 1.2 }}>{t('loginpick_ask')}</h1>
        </div>
      </div>
      <PlayerChoiceList
        players={pick.players}
        label={t('loginpick_ask')}
        busyId={select.isPending ? (select.variables ?? null) : null}
        onChoose={(p) => void choose(p)}
      />
      {pick.can_add ? (
        <button
          type="button"
          onClick={addPlayer}
          style={{
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            height: 60,
            borderRadius: 20,
            border: '3px dashed #1B3B2B',
            background: 'transparent',
            color: '#1B3B2B',
            fontFamily: FONT,
            fontWeight: 900,
            fontSize: 19,
            boxSizing: 'content-box',
            padding: 0,
          }}
        >
          {t('loginpick_add')}
        </button>
      ) : null}
      {error ? (
        <p role="alert" style={{ margin: 0, textAlign: 'center', fontWeight: 800, fontSize: 16, color: '#C8553D' }}>
          {error}
        </p>
      ) : null}
      <p style={{ margin: 'auto 0 0', textAlign: 'center', fontWeight: 700, fontSize: 15, color: '#55685C' }}>
        {t('loginpick_note')}
      </p>
    </div>
  );
}
