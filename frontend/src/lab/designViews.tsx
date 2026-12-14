// Views that exist as separate frames in the design but are overlays/components in the app,
// rendered alone for the visual tests (/lab/design/<Name>). Element views wrap the component in
// [data-visual-root] so only that box is compared.
import type { ComponentType } from 'react';
import '@fontsource/sarabun/400.css';
import '@fontsource/sarabun/600.css';
import '@fontsource/sarabun/700.css';
import { useTranslation } from 'react-i18next';
import { GamePause } from '@/components/GamePause';
import { GameTimeUp } from '@/components/GameTimeUp';
import { StatusScreen } from '@/components/StatusScreen';
import { GameHUD } from '@/components/GameHUD';
import { TabBar } from '@/components/TabBar';
import { StyleGuideView } from './design/StyleGuideView';
import styleGuide from './design/StyleGuide.fixture.json';
import { savePrefs } from '@/app/prefs';

const noop = () => {};

function StyleGuide() {
  const { t } = useTranslation();
  return <StyleGuideView v={styleGuide.vals} t={t} />;
}

export const DESIGN_VIEWS: Record<string, ComponentType> = {
  StatusScreen: () => <StatusScreen />,
  // the design shows sound and vibration switched on
  GamePause: () => (savePrefs({ sound: true, vibration: true }), (<GamePause onResume={noop} onRestart={noop} onQuit={noop} />)),
  GamePauseWalk: () => (savePrefs({ sound: true, vibration: true }), (<GamePause reason="walking" onResume={noop} onRestart={noop} onQuit={noop} />)),
  GameTimeUp: () => <GameTimeUp score="1,880" busy onNext={noop} />,
  GameHUD: () => (
    <div data-visual-root style={{ width: 390, background: '#FFFFFF' }}>
      <GameHUD score="0" time="1:00" />
    </div>
  ),
  TabBar: () => (
    <div data-visual-root style={{ width: 390, marginTop: 40, background: '#FFFFFF' }}>
      <TabBar active="map" />
    </div>
  ),
  StyleGuide,
};
