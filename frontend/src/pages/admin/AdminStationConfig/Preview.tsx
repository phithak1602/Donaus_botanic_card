import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { AdminStationContent, Lang } from '@bcq/shared';
import { FIT_FLOOR, fitZoom } from '@/app/FitScreen';
import { R } from '@/app/paths';
import { loadChineseFont } from '@/i18n/zhFont';
import IntroScreen from '../../player/GameIntro/IntroScreen';
import StationScreen from '../../player/Station/StationScreen';
import { contentFor, gameTitle, introContent, livesOf, timeLabel, type TFn } from '../../player/Station/stationContent';
import { introOfValues, shownFacts, type BuiltIn, type DetailValues } from './detailForm';
import { FRAME, PHONE, type PreviewView } from './previewFrame';

export interface PreviewProps {
  view: PreviewView;
  lang: Lang;
  t: TFn;
  content: AdminStationContent;
  values: DetailValues;
  builtIn: BuiltIn;
}

const CHECKIN_LEFT_MS = 28 * 60_000;

export default function Preview({ view, lang, t, content, values, builtIn }: PreviewProps) {
  const frame = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [fit, setFit] = useState(1);
  const [fonts, setFonts] = useState(0);

  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => setScale(el.clientWidth ? el.clientWidth / PHONE.width : 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (lang === 'zh') void loadChineseFont();
  }, [lang]);

  useEffect(() => {
    const loaded = () => setFonts((n) => n + 1);
    document.fonts?.addEventListener?.('loadingdone', loaded);
    return () => document.fonts?.removeEventListener?.('loadingdone', loaded);
  }, []);

  useLayoutEffect(() => {
    const el = page.current;
    if (!el) return;
    const natural = (z: number) => {
      el.style.width = `${PHONE.width / z}px`;
      el.style.setProperty('--fit-w', `${PHONE.width / z}px`);
      el.classList.add('fit-measure');
      const box = el.getBoundingClientRect();
      el.classList.remove('fit-measure');
      return box.width ? (box.height / box.width) * PHONE.width : 0;
    };
    let z = fitZoom(natural(1), PHONE.height);
    for (let i = 0; i < 3 && z < 1 && z > FIT_FLOOR; i++) {
      const height = natural(z);
      if (height <= PHONE.height + 0.5) break;
      z = Math.max(FIT_FLOOR, Math.floor(z * (PHONE.height / height) * 1000) / 1000);
    }
    el.style.width = `${PHONE.width / z}px`;
    el.style.setProperty('--fit-w', `${PHONE.width / z}px`);
    setFit(z);
  }, [view, lang, values, scale, fonts]);

  const c = contentFor(content.game);
  const intro = introOfValues(values, builtIn);
  const params = content.preview.params;
  const time = timeLabel(t, params, c.timeUnit);
  const vars: CSSProperties & Record<'--fit-h' | '--fit-w', string> = {
    width: PHONE.width / fit,
    zoom: scale * fit,
    lineHeight: 'normal',
    '--fit-h': `${PHONE.height / fit}px`,
    '--fit-w': `${PHONE.width / fit}px`,
  };
  const go = { to: R.Scanner, label: t('common_start'), icon: <path d="M7 4.5v15l12-7.5z" /> };

  return (
    <div ref={frame} style={FRAME} role="img" aria-label="ตัวอย่างหน้าจอผู้เล่น">
      <div ref={page} inert className="fit-zoom" style={vars}>
        {view === 'intro' ? (
          <IntroScreen
            t={t}
            lang={lang}
            no={content.station_id}
            mode={content.preview.mode}
            time={time}
            content={introContent(t, lang, content.game, params, intro)}
            bg={c.bg}
            mascot={values.mascot}
            back={R.MapScreen}
          />
        ) : (
          <StationScreen
            t={t}
            lang={lang}
            no={content.station_id}
            name={values.house[lang].trim() || values.house.th.trim()}
            title={gameTitle(t, lang, content.game, intro.title)}
            bg={c.bg}
            mascot={values.mascot}
            line={null}
            facts={shownFacts(values.facts, lang, content.preview)}
            time={time}
            lives={livesOf(params)}
            maxAtk={content.preview.max_atk}
            playsLeft={content.preview.plays_per_day}
            perDay={content.preview.plays_per_day}
            card={null}
            bestStep={null}
            gpToast={0}
            left={CHECKIN_LEFT_MS}
            back={R.MapScreen}
            action={go}
          />
        )}
      </div>
    </div>
  );
}
