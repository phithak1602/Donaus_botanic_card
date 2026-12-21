import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiError } from '@/api/client';
import { wallpaperFile } from '@/api/rewards';
import { saveFile } from '@/app/saveFile';
import { isIos } from '@/offline/installPrompt';

type Outcome = 'saved' | 'cancelled';

async function saveWallpaper(id: number): Promise<Outcome> {
  const picture = await wallpaperFile(id);
  const name = `botanic-wallpaper-${id}.${picture.type === 'image/png' ? 'png' : 'jpg'}`;
  const file = new File([picture], name, { type: picture.type });
  if (isIos() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'saved';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    }
  }
  saveFile(file, name);
  return 'saved';
}

export interface SaveMessage {
  failed: boolean;
  text: string;
}

export function useSaveWallpaper() {
  const { t } = useTranslation();
  const running = useRef(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<SaveMessage | null>(null);

  const save = async (id: number) => {
    if (running.current) return;
    running.current = true;
    setSaving(true);
    setMessage(null);
    try {
      if ((await saveWallpaper(id)) === 'saved') setMessage({ failed: false, text: t('rewards_wallpaper_saved') });
    } catch (e) {
      const key = isApiError(e, 'OFFLINE') ? 'rewards_err_OFFLINE' : 'rewards_wallpaper_failed';
      setMessage({ failed: true, text: t(key) });
    } finally {
      running.current = false;
      setSaving(false);
    }
  };

  return { save, saving, message };
}
