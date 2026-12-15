import { useTranslation } from 'react-i18next';
import type { PlayerChoice } from '@bcq/shared';
import { cream, gold, goldDeep, lime, listRow, mutedOnCream, purple } from '@/theme/themeA';

const AVATAR_BG = [gold, lime, purple];

const initialOf = (name: string) => Array.from(name.replace(/^น้อง/, '').trim() || name)[0] ?? '?';

interface PlayerChoiceListProps {
  players: PlayerChoice[];
  label: string;
  busyId: number | null;
  onChoose: (player: PlayerChoice) => void;
}

export function PlayerChoiceList({ players, label, busyId, onChoose }: PlayerChoiceListProps) {
  const { t } = useTranslation();
  return (
    <div role="radiogroup" aria-label={label} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {players.map((p, i) => {
        const adult = p.age_group === 'adult';
        const run = p.run_today
          ? t('loginpick_run_today', { done: p.run_today.done, total: p.run_today.total })
          : t('loginpick_run_none');
        return (
          <button
            key={p.id}
            type="button"
            role="radio"
            data-testid="player-choice"
            aria-checked={busyId === p.id}
            disabled={busyId != null}
            onClick={() => onChoose(p)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              minHeight: 84,
              padding: '10px 14px',
              margin: 0,
              boxSizing: 'border-box',
              ...listRow,
              font: 'inherit',
              textAlign: 'left',
              animation: `rise .4s ease-out ${(0.1 * i).toFixed(1)}s both`,
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 56,
                height: 56,
                flexShrink: 0,
                borderRadius: '50%',
                background: AVATAR_BG[i % AVATAR_BG.length],
                border: `2px solid ${goldDeep}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: 24,
              }}
            >
              {initialOf(p.nickname)}
            </span>
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontWeight: 800, fontSize: 21, lineHeight: 1.15, overflowWrap: 'anywhere' }}>
                {p.nickname}
              </span>
              <span style={{ fontWeight: 500, fontSize: 15, color: mutedOnCream }}>
                <span style={{ whiteSpace: 'nowrap' }}>{run}</span>{' '}
                <span style={{ whiteSpace: 'nowrap' }}>{t('loginpick_cards_n', { count: p.cards })}</span>
              </span>
            </span>
            <span
              style={{
                flexShrink: 0,
                height: 30,
                padding: '0 10px',
                borderRadius: 999,
                background: adult ? cream : lime,
                border: `2px solid ${goldDeep}`,
                display: 'inline-flex',
                alignItems: 'center',
                fontWeight: 800,
                fontSize: 14,
              }}
            >
              {t(adult ? 'loginpick_adult' : 'loginpick_child')}
            </span>
          </button>
        );
      })}
    </div>
  );
}
