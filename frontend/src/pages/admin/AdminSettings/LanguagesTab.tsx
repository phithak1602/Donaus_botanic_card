import type { Lang, LanguageSettings } from '@bcq/shared';
import Choice from '../_shared/Choice';
import { LANG_TH } from './changes';
import { Group, Labelled, Tick } from './fields';

const LANGS: Lang[] = ['th', 'en', 'zh'];

export interface LanguagesTabProps {
  value: LanguageSettings;
  onChange: (value: LanguageSettings) => void;
}

export default function LanguagesTab({ value, onChange }: LanguagesTabProps) {
  const turn = (lang: Lang, on: boolean) => {
    const enabled = LANGS.filter((l) => (l === lang ? on : value.enabled.includes(l)));
    const kept = (l: Lang): Lang => (enabled.includes(l) ? l : 'th');
    onChange({ ...value, enabled, default: kept(value.default), fallback: kept(value.fallback) });
  };
  const offered = LANGS.filter((l) => value.enabled.includes(l)).map((l) => ({ value: l, label: LANG_TH[l] }));
  return (
    <>
      <Group first title="ภาษาที่เปิดให้ผู้เล่น" note="ภาษาไทยปิดไม่ได้ ผู้เล่นเปลี่ยนภาษาเองได้ที่หน้าแรก">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 40px' }}>
          {LANGS.map((l) => (
            <Tick
              key={l}
              checked={l === 'th' || value.enabled.includes(l)}
              disabled={l === 'th'}
              onChange={(on) => turn(l, on)}
            >
              <span lang={l === 'zh' ? 'zh-Hans' : l}>{LANG_TH[l]}</span>
            </Tick>
          ))}
        </div>
      </Group>
      <Group title="ภาษาเริ่มต้น" note="ภาษาแรกที่ผู้เล่นเห็น">
        <div style={{ maxWidth: 280 }}>
          <Labelled label="เริ่มต้นด้วย">
            <Choice<Lang | 'auto'>
              label="เริ่มต้นด้วย"
              value={value.auto_detect ? 'auto' : value.default}
              options={[...offered, { value: 'auto', label: 'ตามภาษาเครื่อง' }]}
              onChange={(v) =>
                onChange(v === 'auto' ? { ...value, auto_detect: true } : { ...value, auto_detect: false, default: v })
              }
            />
          </Labelled>
        </div>
      </Group>
      <Group title="เมื่อยังไม่มีคำแปล" note="แสดงภาษานี้แทนชั่วคราว">
        <div style={{ maxWidth: 280 }}>
          <Labelled label="ใช้ภาษา">
            <Choice<Lang>
              label="ใช้ภาษา"
              value={value.fallback}
              options={offered}
              onChange={(fallback) => onChange({ ...value, fallback })}
            />
          </Labelled>
        </div>
      </Group>
    </>
  );
}
