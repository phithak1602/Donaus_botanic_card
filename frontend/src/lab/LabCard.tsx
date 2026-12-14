// /lab/card — every tier, front and back, in 3 languages, plus long-name cases (PROMPTS ขั้นตอน C ข้อ 8).
// ?tier=epic&side=front&lang=en&w=1200&solo=1 renders one card alone (card.spec.ts visual test).
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { Lang, Tier } from '@bcq/shared';
import { PlantCard, type PlantCardProps } from '@/components/PlantCard';
import { IMG } from '@/assets/manifest';
import { loadLocale } from '@/i18n';

const TIERS: Tier[] = ['seedling', 'common', 'rare', 'epic', 'legend', 'heritage'];
const LANGS: Lang[] = ['th', 'en', 'zh'];

const SAMPLE: Record<Lang, Omit<PlantCardProps, 'tier'>> = {
  th: {
    cardName: 'ถังทอง',
    sci: 'Kroenleinia grusonii',
    status: 'EN',
    cites: 'II',
    station: 'สถานี 7 · พืชทนแล้ง',
    step: 9,
    fact: 'หนามคือใบที่ลดรูป ช่วยเก็บน้ำ ลำต้นอวบน้ำเก็บน้ำได้นานหลายเดือน',
    atk: 1750,
    no: 'No.07/10',
    art: IMG.card_golden_barrel,
    element: 'dry',
    back: {
      traits: 'ลำต้นทรงกลม มีสันและหนามสีทอง โตช้ามาก',
      significance: 'พืชถิ่นเดียวของเม็กซิโก ประชากรในธรรมชาติลดลงมาก',
      location: 'สถานี 7 · โรงเรือนพืชทนแล้ง',
      didYouKnow: 'หนามคือใบที่ลดรูป ช่วยลดการเสียน้ำ',
      earnedAt: 'ได้เมื่อ 14 ก.พ. 2570',
      serial: 'BCQ27-07-000123',
    },
  },
  en: {
    cardName: 'Golden barrel cactus',
    sci: 'Kroenleinia grusonii',
    status: 'EN',
    cites: 'II',
    station: 'Station 7 · Desert plants',
    step: 9,
    fact: 'Spines are reduced leaves that save water; the swollen stem stores water for months.',
    atk: 1750,
    no: 'No.07/10',
    art: IMG.card_golden_barrel,
    element: 'dry',
    back: {
      traits: 'Round ribbed stem with golden spines; grows very slowly.',
      significance: 'Endemic to Mexico; wild populations have fallen sharply.',
      location: 'Station 7 · Desert plants house',
      didYouKnow: 'Spines are reduced leaves that cut water loss.',
      earnedAt: 'Got on 14 Feb 2027',
      serial: 'BCQ27-07-000123',
    },
  },
  zh: {
    cardName: '金琥',
    sci: 'Kroenleinia grusonii',
    status: 'EN',
    cites: 'II',
    station: '第7站 · 耐旱植物',
    step: 9,
    fact: '刺是退化的叶子，可减少水分流失；肥厚的茎能储水数月。',
    atk: 1750,
    no: 'No.07/10',
    art: IMG.card_golden_barrel,
    element: 'dry',
    back: {
      traits: '球形茎有棱，金色刺，生长非常缓慢。',
      significance: '墨西哥特有种，野生种群大幅减少。',
      location: '第7站 · 耐旱植物温室',
      didYouKnow: '刺是退化的叶子，可减少水分流失。',
      earnedAt: '2027年2月14日获得',
      serial: 'BCQ27-07-000123',
    },
  },
};

const LONG: Omit<PlantCardProps, 'tier'> = {
  cardName: 'เขนงนายพราน (หม้อข้าวหม้อแกงลิง)',
  sci: 'Nepenthes mirabilis var. globosa (very long scientific name)',
  status: 'VU (TH)',
  cites: 'II',
  station: 'สถานี 1 · โรงเรือนพืชกินแมลง (ชื่อสถานียาวมาก)',
  step: 10,
  fact: 'หม้อข้าวหม้อแกงลิงดักแมลงด้วยหม้อที่มีน้ำย่อย ขอบหม้อลื่นทำให้แมลงตกลงไปแล้วปีนออกไม่ได้ ข้อความนี้ยาวเกินสามบรรทัดเพื่อทดสอบการย่อตัวอักษร',
  atk: 12000,
  no: 'No.01/10',
  art: null,
  element: 'water',
};

const tierAtk: Record<Tier, number | null> = { seedling: 600, common: 900, rare: 1200, epic: 1750, legend: 2400, heritage: null };

export default function LabCard() {
  const [sp] = useSearchParams();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    Promise.all(LANGS.map(loadLocale)).then(() => setReady(true));
  }, []);
  if (!ready) return null;

  if (sp.get('solo')) {
    const tier = (sp.get('tier') as Tier) || 'epic';
    const lang = (sp.get('lang') as Lang) || 'th';
    const w = Number(sp.get('w') || 600);
    return (
      <div style={{ padding: 0, margin: 0, background: 'transparent', width: w }}>
        <PlantCard {...SAMPLE[lang]} tier={tier} atk={tierAtk[tier]} side={(sp.get('side') as 'front') || 'front'} lang={lang} width={w} effects={sp.get('fx') === '1'} />
      </div>
    );
  }

  return (
    <div style={{ background: '#1B3B2B', minHeight: '100dvh', padding: 20, fontFamily: 'Sarabun, sans-serif', color: '#F7F2E6' }}>
      <h1 style={{ marginTop: 0 }}>PlantCard · ทุกระดับ หน้า/หลัง 3 ภาษา</h1>
      {LANGS.map((lang) => (
        <section key={lang} style={{ marginBottom: 32 }}>
          <h2>{lang}</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18 }}>
            {TIERS.map((tier) => (
              <div key={tier} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span>{tier}</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <PlantCard {...SAMPLE[lang]} tier={tier} atk={tierAtk[tier]} lang={lang} width={240} />
                  <PlantCard {...SAMPLE[lang]} tier={tier} atk={tierAtk[tier]} lang={lang} width={240} side="back" />
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
      <section>
        <h2>ชื่อยาว / ไม่มีภาพ / ขนาดต่าง ๆ</h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'flex-start' }}>
          <PlantCard {...LONG} tier="legend" width={300} />
          <PlantCard {...LONG} tier="rare" width={160} />
          <PlantCard {...LONG} tier="seedling" width={110} />
          <PlantCard {...SAMPLE.th} tier="epic" side="cover" width={160} />
        </div>
      </section>
    </div>
  );
}
