import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { OwnedWallpaper, RewardItemView } from '@bcq/shared';
import KeepWords from '@/components/KeepWords';
import { Sheet } from '@/components/Sheet';
import { fmtNum } from '@/i18n';
import { forest, lineOnCream, mutedOnCream, primaryButton, saleRed, secondaryButton } from '@/theme/themeA';
import { useSaveWallpaper } from './useSaveWallpaper';

const bigButton: CSSProperties = {
  height: 'auto',
  minHeight: 56,
  borderRadius: 18,
  fontFamily: 'inherit',
  fontSize: 19,
  cursor: 'pointer',
  flexShrink: 0,
};

const outcome: CSSProperties = {
  margin: 0,
  minHeight: 56,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  textAlign: 'center',
  fontWeight: 700,
  fontSize: 16,
  lineHeight: 1.5,
};

const words: CSSProperties = {
  margin: 0,
  minHeight: 82,
  fontWeight: 500,
  fontSize: 17,
  lineHeight: 1.6,
  color: mutedOnCream,
};

interface PictureProps {
  src: string | null;
}

function Picture({ src }: PictureProps) {
  return (
    <span
      aria-hidden="true"
      style={{
        alignSelf: 'center',
        flexShrink: 0,
        height: 'min(270px, 36dvh)',
        aspectRatio: '2 / 3',
        borderRadius: 18,
        overflow: 'hidden',
        background: lineOnCream,
        color: forest,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {src ? (
        <img
          src={src}
          alt=""
          width={180}
          height={270}
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
        />
      ) : (
        <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </span>
  );
}

interface WallpaperSheetProps {
  item: RewardItemView;
  name: string;
  available: number;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}

export function WallpaperSheet({ item, name, available, busy, error, onConfirm, onClose }: WallpaperSheetProps) {
  const { t } = useTranslation();
  const out = item.stock != null && item.stock <= 0;
  const short = Math.max(0, item.cost_gp - available);
  const can = item.available && !out && short === 0;
  return (
    <Sheet title={<KeepWords text={name} />} testId="wallpaper-sheet" onClose={onClose}>
      <Picture src={item.image} />
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          minHeight: 56,
          flexShrink: 0,
          boxSizing: 'border-box',
          borderTop: `2px solid ${lineOnCream}`,
          borderBottom: `2px solid ${lineOnCream}`,
        }}
      >
        <span style={{ fontWeight: 500, fontSize: 17, color: mutedOnCream }}>{t('rewards_wallpaper_points')}</span>
        <span style={{ fontWeight: 800, fontSize: 24, lineHeight: 1.4, fontVariantNumeric: 'tabular-nums' }}>
          {t('rewards_n_gp', { gp: fmtNum(available) })}
        </span>
      </div>
      <p
        role={error ? 'alert' : undefined}
        style={{ ...words, ...(error ? { fontWeight: 700, color: saleRed } : null) }}
      >
        <KeepWords text={error ?? t('rewards_wallpaper_how')} />
      </p>
      <button
        type="button"
        data-testid="wallpaper-confirm"
        onClick={onConfirm}
        disabled={!can || busy}
        style={{
          ...primaryButton,
          ...bigButton,
          opacity: busy ? 0.7 : 1,
          ...(can
            ? null
            : {
                background: lineOnCream,
                color: mutedOnCream,
                border: `3px solid ${lineOnCream}`,
                boxShadow: 'none',
                cursor: 'default',
              }),
        }}
      >
        {out
          ? t('rewards_detail_out')
          : short
            ? t('rewards_detail_need_more', { gp: fmtNum(short) })
            : t('rewards_detail_confirm', { gp: fmtNum(item.cost_gp) })}
      </button>
    </Sheet>
  );
}

interface WallpaperDoneProps {
  wallpaper: OwnedWallpaper;
  onClose: () => void;
}

export function WallpaperDone({ wallpaper, onClose }: WallpaperDoneProps) {
  const { t } = useTranslation();
  const { save, saving, message } = useSaveWallpaper(wallpaper.id);
  return (
    <Sheet title={t('rewards_wallpaper_done')} testId="wallpaper-done" onClose={onClose}>
      <Picture src={wallpaper.image} />
      <p
        role={message?.failed ? 'alert' : 'status'}
        style={{ ...outcome, color: message?.failed ? saleRed : mutedOnCream }}
      >
        <span>
          <KeepWords text={message?.text ?? t('rewards_wallpaper_again')} />
        </span>
      </p>
      <button
        type="button"
        onClick={() => save(wallpaper.id)}
        disabled={saving}
        style={{ ...primaryButton, ...bigButton, opacity: saving ? 0.7 : 1 }}
      >
        {t('rewards_wallpaper_save')}
      </button>
      <button type="button" onClick={onClose} style={{ ...secondaryButton, ...bigButton }}>
        {t('rewards_wallpaper_back')}
      </button>
    </Sheet>
  );
}
