import { useTranslation } from 'react-i18next';
import type { PlayerChoice } from '@bcq/shared';
import { PlayerChoiceList } from '@/components/PlayerChoiceList';
import { Sheet } from '@/components/Sheet';
import { buttonGreen, forest, mutedOnCream, saleRed, secondaryButton } from '@/theme/themeA';

const FONT = "Prompt, 'Noto Sans SC', sans-serif";

interface ExistingAccountsProps {
  players: PlayerChoice[];
  canAdd: boolean;
  nickname: string;
  busyId: number | null;
  creating: boolean;
  error: string;
  onChoose: (player: PlayerChoice) => void;
  onCreate: () => void;
}

export function ExistingAccounts({
  players,
  canAdd,
  nickname,
  busyId,
  creating,
  error,
  onChoose,
  onCreate,
}: ExistingAccountsProps) {
  const { t } = useTranslation();
  const locked = busyId != null || creating;

  return (
    <Sheet title={t('register_existing_title')} testId="existing-accounts">
      <p style={{ margin: 0, fontWeight: 700, fontSize: 16, lineHeight: 1.6, color: mutedOnCream }}>
        {t('register_existing_hint')}
      </p>
      <PlayerChoiceList players={players} label={t('register_existing_title')} busyId={busyId} onChoose={onChoose} />
      {canAdd ? (
        <button
          type="button"
          data-testid="existing-create"
          onClick={onCreate}
          disabled={locked}
          style={{
            ...secondaryButton,
            height: 'auto',
            minHeight: 60,
            padding: '6px 14px',
            border: `3px dashed ${buttonGreen}`,
            color: forest,
            fontFamily: FONT,
            fontWeight: 900,
            fontSize: 18,
            lineHeight: 1.6,
            overflowWrap: 'anywhere',
          }}
        >
          {nickname ? t('register_existing_create', { name: nickname }) : t('register_existing_create_plain')}
        </button>
      ) : (
        <p style={{ margin: 0, textAlign: 'center', fontWeight: 800, fontSize: 16, lineHeight: 1.6 }}>
          {t('register_existing_full')}
        </p>
      )}
      <p
        role="alert"
        style={{ margin: 0, minHeight: 26, textAlign: 'center', fontWeight: 800, fontSize: 16, color: saleRed }}
      >
        {error}
      </p>
    </Sheet>
  );
}
