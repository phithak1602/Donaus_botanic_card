import { useTranslation } from 'react-i18next';
import type { OwnedWallpaper } from '@bcq/shared';
import KeepWords from '@/components/KeepWords';
import { currentLang } from '@/i18n';
import { cream, forest, iconTile, lime, listRow, secondaryButton } from '@/theme/themeA';
import { loc } from './format';
import { useSaveWallpaper } from './useSaveWallpaper';

interface MyWallpapersProps {
  wallpapers: OwnedWallpaper[];
}

export function MyWallpapers({ wallpapers }: MyWallpapersProps) {
  const { t } = useTranslation();
  const lang = currentLang();
  const { save, saving, message } = useSaveWallpaper();
  return (
    <section
      data-testid="my-wallpapers"
      aria-labelledby="my-wallpapers-title"
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      <h2
        id="my-wallpapers-title"
        style={{ margin: '8px 4px 0', fontWeight: 800, fontSize: 20, lineHeight: 1.4, color: cream }}
      >
        {t('rewards_wallpaper_mine')}
      </h2>
      {wallpapers.map((w) => {
        const name = loc(w.name, lang);
        return (
          <div
            key={w.id}
            style={{
              ...listRow,
              minHeight: 72,
              padding: '10px 12px',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <span
              aria-hidden="true"
              style={{
                ...iconTile(w.image ? cream : lime),
                width: 52,
                height: 52,
                borderRadius: 16,
                overflow: 'hidden',
                color: forest,
              }}
            >
              {w.image ? (
                <img
                  src={w.image}
                  alt=""
                  width={52}
                  height={52}
                  loading="lazy"
                  decoding="async"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d="M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </span>
            <span
              style={{
                flex: 1,
                minWidth: 0,
                overflowWrap: 'anywhere',
                fontWeight: 700,
                fontSize: 17,
                lineHeight: 1.4,
              }}
            >
              <KeepWords text={name} />
            </span>
            <button
              type="button"
              onClick={() => save(w.id)}
              disabled={saving}
              aria-label={`${t('rewards_wallpaper_save')} ${name}`}
              style={{
                ...secondaryButton,
                minWidth: 96,
                height: 48,
                flexShrink: 0,
                padding: '0 12px',
                borderRadius: 14,
                fontFamily: 'inherit',
                fontSize: 16,
                cursor: 'pointer',
                opacity: saving ? 0.7 : 1,
              }}
            >
              {t('rewards_wallpaper_save_short')}
            </button>
          </div>
        );
      })}
      <p
        role={message?.failed ? 'alert' : 'status'}
        style={{
          margin: '0 4px',
          minHeight: 52,
          fontWeight: 700,
          fontSize: 16,
          lineHeight: 1.6,
          color: cream,
        }}
      >
        <KeepWords text={message?.text ?? t('rewards_wallpaper_again_here')} />
      </p>
    </section>
  );
}
