import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { checkNickname, type Me } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { useAckRenameNotice, useMe, useUpdateMe } from '@/api/onboarding';
import { forest, inputField, inputFocusOutline, lineOnCream, mutedOnCream, saleRed } from '@/theme/themeA';
import { GameButton } from './GameButton';
import { NICKNAME_ERROR_TEXT } from './nicknameErrors';
import { Sheet } from './Sheet';

const FONT = "Prompt, 'Noto Sans SC', sans-serif";
const NAME_ID = 'rename-own-name';

export default function RenameNotice() {
  const me = useMe();
  return me.data?.rename_notice ? <Notice me={me.data} /> : null;
}

interface NoticeProps {
  me: Me;
}

function Notice({ me }: NoticeProps) {
  const { t } = useTranslation();
  const ack = useAckRenameNotice();
  const update = useUpdateMe();
  const [own, setOwn] = useState(false);
  const [name, setName] = useState(me.nickname);
  const [error, setError] = useState('');
  const [focus, setFocus] = useState(false);
  const keep = () => ack.mutate();

  if (!own) {
    return (
      <Sheet title={t('rename_title')} testId="rename-notice">
        <p style={{ margin: 0, fontWeight: 600, fontSize: 17, lineHeight: 1.6 }}>{t('rename_body')}</p>
        <p
          style={{
            margin: 0,
            padding: '10px 0',
            borderTop: `2px solid ${lineOnCream}`,
            borderBottom: `2px solid ${lineOnCream}`,
            lineHeight: 1.6,
          }}
        >
          <span style={{ display: 'block', fontWeight: 700, fontSize: 16, color: mutedOnCream }}>
            {t('rename_new_name')}
          </span>
          <span style={{ display: 'block', fontWeight: 900, fontSize: 24, overflowWrap: 'anywhere' }}>
            {me.nickname}
          </span>
        </p>
        <GameButton onClick={keep} height={60} fontSize={20}>
          {t('rename_keep')}
        </GameButton>
        <GameButton variant="secondary" onClick={() => setOwn(true)} height={56} fontSize={18}>
          {t('rename_choose')}
        </GameButton>
      </Sheet>
    );
  }

  const save = async () => {
    if (update.isPending) return;
    if (name.trim() === me.nickname) return keep();
    const checked = checkNickname(name);
    if (!checked.ok) return setError(t(NICKNAME_ERROR_TEXT[checked.code]));
    setError('');
    try {
      await update.mutateAsync({ nickname: checked.value });
    } catch (e) {
      setError(t((isApiError(e) && NICKNAME_ERROR_TEXT[e.code]) || 'profile_name_failed'));
    }
  };

  return (
    <Sheet title={t('rename_choose_title')} testId="rename-notice" onClose={keep}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        style={{ display: 'flex', flexDirection: 'column', gap: 8, fontFamily: FONT, color: forest }}
      >
        <label htmlFor={NAME_ID} style={{ fontWeight: 800, fontSize: 17, lineHeight: 1.6 }}>
          {t('profile_game_name')}
        </label>
        <input
          id={NAME_ID}
          value={name}
          autoFocus
          autoComplete="off"
          aria-describedby={`${NAME_ID}-hint ${NAME_ID}-error`}
          aria-invalid={error ? true : undefined}
          onChange={(e) => {
            setName(e.target.value);
            setError('');
          }}
          onFocus={(e) => {
            setFocus(true);
            e.target.select();
          }}
          onBlur={() => setFocus(false)}
          style={{
            ...inputField,
            ...(focus ? inputFocusOutline : null),
            width: '100%',
            minWidth: 0,
            height: 56,
            fontWeight: 800,
            fontSize: 20,
          }}
        />
        <p
          id={`${NAME_ID}-hint`}
          style={{ margin: 0, fontWeight: 700, fontSize: 16, lineHeight: 1.6, color: mutedOnCream }}
        >
          {t('rename_hint')}
        </p>
        <p
          id={`${NAME_ID}-error`}
          role="alert"
          style={{ margin: 0, minHeight: 52, fontWeight: 800, fontSize: 16, lineHeight: 1.6, color: saleRed }}
        >
          {error}
        </p>
        <GameButton type="submit" height={60} fontSize={20} disabled={update.isPending}>
          {t('rename_save')}
        </GameButton>
      </form>
    </Sheet>
  );
}
