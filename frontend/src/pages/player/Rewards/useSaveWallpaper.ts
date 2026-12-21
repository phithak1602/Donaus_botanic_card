import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isApiError } from '@/api/client';
import { wallpaperFile } from '@/api/rewards';
import { saveFile } from '@/app/saveFile';
import { isIos } from '@/offline/installPrompt';

type Outcome = 'saved' | 'cancelled' | 'tap_again';

async function download(id: number): Promise<File> {
  const picture = await wallpaperFile(id);
  const name = `botanic-wallpaper-${id}.${picture.type === 'image/png' ? 'png' : 'jpg'}`;
  return new File([picture], name, { type: picture.type });
}

async function keepFile(file: File, refusedBefore: boolean): Promise<Outcome> {
  if (isIos() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'saved';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      if (e instanceof DOMException && e.name === 'NotAllowedError' && !refusedBefore) return 'tap_again';
    }
  }
  saveFile(file, file.name);
  return 'saved';
}

export interface SaveMessage {
  failed: boolean;
  text: string;
}

export function useSaveWallpaper(ahead?: number) {
  const { t } = useTranslation();
  const running = useRef(false);
  const kept = useRef<{ id: number; file: Promise<File> } | null>(null);
  const refused = useRef<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<SaveMessage | null>(null);

  const load = (id: number): Promise<File> => {
    if (kept.current?.id === id) return kept.current.file;
    const file = download(id);
    kept.current = { id, file };
    file.catch(() => {
      if (kept.current?.file === file) kept.current = null;
    });
    return file;
  };

  useEffect(() => {
    if (ahead !== undefined) void load(ahead);
  }, [ahead]);

  const save = async (id: number) => {
    if (running.current) return;
    running.current = true;
    setSaving(true);
    setMessage(null);
    try {
      const outcome = await keepFile(await load(id), refused.current === id);
      refused.current = outcome === 'tap_again' ? id : null;
      if (outcome === 'saved') setMessage({ failed: false, text: t('rewards_wallpaper_saved') });
      if (outcome === 'tap_again') setMessage({ failed: false, text: t('rewards_wallpaper_tap_again') });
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
