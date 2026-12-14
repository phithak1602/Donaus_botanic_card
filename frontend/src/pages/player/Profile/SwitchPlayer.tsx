import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import type { PlayerChoice } from '@bcq/shared';
import { usePlayersOfPhone, useSwitchPlayer } from '@/api/onboarding';
import { PlayerChoiceList } from '@/components/PlayerChoiceList';
import { Sheet } from '@/components/Sheet';
import { errorKey, goAfterSignIn } from '../Login/signin';

const INK = '#1B3B2B';
const FONT = "Prompt, 'Noto Sans SC', sans-serif";
const muted = { margin: 0, fontWeight: 700, fontSize: 16, lineHeight: 1.6, color: '#55685C' } as const;

interface SwitchPlayerProps {
  nickname: string;
  onClose: () => void;
}

export function SwitchPlayer({ nickname, onClose }: SwitchPlayerProps) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const list = usePlayersOfPhone(true);
  const switcher = useSwitchPlayer();
  const [error, setError] = useState('');

  const others = list.data ? list.data.players.filter((p) => p.id !== list.data.current) : [];

  async function choose(p: PlayerChoice) {
    setError('');
    try {
      await switcher.mutateAsync(p.id);
      await goAfterSignIn(qc, nav);
    } catch (e) {
      setError(t(errorKey(e)));
    }
  }

  return (
    <Sheet title={t('profile_switch_player')} testId="switch-player" onClose={onClose}>
      <p style={muted}>{t('profile_switch_now', { name: nickname })}</p>
      {list.isPending ? (
        <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[0, 1].map((i) => (
            <div key={i} style={{ height: 84, borderRadius: 22, background: '#ECE6D8' }} />
          ))}
        </div>
      ) : list.isError ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
          <p role="alert" style={{ ...muted, color: '#C8553D', textAlign: 'center' }}>
            {t('profile_load_failed')}
          </p>
          <button
            type="button"
            onClick={() => void list.refetch()}
            style={{
              minHeight: 48,
              padding: '0 22px',
              borderRadius: 16,
              border: `3px solid ${INK}`,
              background: '#FFFDF8',
              color: INK,
              fontFamily: FONT,
              fontWeight: 900,
              fontSize: 17,
            }}
          >
            {t('common_try_again')}
          </button>
        </div>
      ) : others.length === 0 ? (
        <p data-testid="switch-player-empty" style={muted}>
          {t('profile_switch_only_one')}
        </p>
      ) : (
        <>
          <p style={muted}>{t('profile_switch_hint')}</p>
          <PlayerChoiceList
            players={others}
            label={t('profile_switch_player')}
            busyId={switcher.isPending ? (switcher.variables ?? null) : null}
            onChoose={(p) => void choose(p)}
          />
        </>
      )}
      <p
        role="alert"
        style={{ margin: 0, minHeight: 26, textAlign: 'center', fontWeight: 800, fontSize: 16, color: '#C8553D' }}
      >
        {error}
      </p>
    </Sheet>
  );
}
