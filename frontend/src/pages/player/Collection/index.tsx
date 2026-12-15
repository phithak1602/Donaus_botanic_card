// Collection (/cards) — design/screens/Collection.dc.html. GET /me/cards?season=: every card of the season, owned
// ones with their art + ATK, the rest as locked shadows. Tabs per kind (main = the 10 station cards, explore,
// knowledge, royal, secret) with owned/total counts, the season picker and the species counter (x/25).
// Tap an owned card → CardDetail. Owner, 2026-12-08: each tile is the real card (the owner's template, PlantCard;
// a card not collected yet shows the card's back, dimmed, with a lock), and no scroll bar under the tabs.
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, Navigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { CollectionResponse } from '@bcq/shared';
import { useCollection, useSeasons } from '@/api/cards';
import { P, R } from '@/app/paths';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { TabBar } from '@/components/TabBar';
import { HomeButton } from '@/components/HomeButton';
import { PAGE_HEADER_ROW, PAGE_TITLE } from '@/components/PageHeader';
import { routeForError } from '../Station/errors';
import { PlantCard } from '@/components/PlantCard';
import { plantCardProps } from '../CardDetail/cardProps';
import { buttonGreen, cream, creamA, forest, forestGround, gold, goldA, goldDeep, goldPill, lime, lineOnCream, mutedOnCream, secondaryButton } from '@/theme/themeA';

const INK = forest;
const ff = "Prompt, 'Noto Sans SC'";

type TabId = 'hero' | 'explore' | 'know' | 'heritage' | 'secret';
type Card = CollectionResponse['cards'][number];

const IN_TAB: Record<TabId, (c: Card) => boolean> = {
  // the 10 station cards (9 main + station 6's royal card, 04 §3)
  hero: (c) => c.station_id != null,
  explore: (c) => c.kind === 'explorer',
  know: (c) => c.kind === 'knowledge',
  heritage: (c) => c.kind === 'heritage',
  secret: (c) => c.kind === 'secret',
};
const TAB_LABEL: Record<Exclude<TabId, 'secret'>, string> = {
  hero: 'collection_tab_main',
  explore: 'collection_tab_explore',
  know: 'collection_tab_knowledge',
  heritage: 'collection_tab_royal',
};
const TABS: TabId[] = ['hero', 'explore', 'know', 'heritage', 'secret'];
/** cards per row (owner, 2026-12-10, mockup A): 3 bigger cards with the plant's name and ATK under each */
const COLS = 3;
const GAP_X = 10;
const CARD_RATIO = 1.4;
const TAB_BORDER = 6;
const TAB_GAP = 6;

export default function Collection() {
  const { t } = useTranslation();
  const lang = currentLang();
  const [season, setSeason] = useState<number | undefined>(undefined);
  const [tab, setTab] = useState<TabId>('hero');
  const [seasonOpen, setSeasonOpen] = useState(false);
  const q = useCollection(season);
  const seasons = useSeasons();
  // card width from the grid's width (PlantCard is drawn at a pixel width)
  const gridRef = useRef<HTMLDivElement>(null);
  const [cardW, setCardW] = useState(108);
  useLayoutEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const read = () => {
      const w = Math.floor((el.clientWidth - 32 - GAP_X * (COLS - 1)) / COLS);
      if (w > 0) setCardW((old) => (old === w ? old : w));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const data = q.data;
  // the 5 kinds sit in one row when their names fit (all languages at 390 px); a narrow phone with long names gets
  // an even 3 + 2 grid instead of one tab left alone on a second line
  const tabsRef = useRef<HTMLDivElement>(null);
  const [tabRows, setTabRows] = useState<1 | 2>(1);
  useLayoutEffect(() => {
    const el = tabsRef.current;
    if (!el) return;
    const check = () => {
      const tabs = [...el.querySelectorAll<HTMLElement>('[role=tab]')];
      const need = tabs.reduce((w, b) => w + Math.max(...[...b.children].map((c) => (c as HTMLElement).scrollWidth)) + 6 + TAB_BORDER, 0) + TAB_GAP * (tabs.length - 1);
      const rows = need > el.clientWidth ? 2 : 1;
      setTabRows((old) => (old === rows ? old : rows));
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    document.fonts?.ready.then(check);
    return () => ro.disconnect();
  }, [lang, data]);

  const errRoute = q.error ? routeForError(q.error) : null;
  const cards = useMemo(() => data?.cards ?? [], [data]);
  // the species counter (04 §3: 25 per season); the secret card is the reward for the full set, not one of them
  const species = cards.filter((c) => c.kind !== 'secret');
  const owned = species.filter((c) => c.owned).length;
  const shown = cards.filter(IN_TAB[tab]);
  if (errRoute && errRoute !== R.ErrOffline) return <Navigate to={errRoute} replace />;

  const seasonName = data
    ? (data.season.name[lang] ?? data.season.name.th ?? t('collection_season_n', { n: data.season.id }))
    : t('collection_season');
  const current = data?.season.id ?? 1;
  // the picker: GET /seasons (live / ended, newest first) plus the season shown (it may be a draft in testing);
  // until the list loads, seasons 1 … current by number
  const picker: { id: number; name: string }[] = seasons.data
    ? [...(seasons.data.some((x) => x.id === current) ? [] : [{ id: current, name: seasonName }]), ...seasons.data]
    : Array.from({ length: current }, (_, i) => ({ id: current - i, name: t('collection_season_n', { n: current - i }) }));

  return (
    <div
      lang={LANG_TAG[lang]}
      style={{
        width: '100%',
        maxWidth: 480,
        margin: '0 auto',
        minHeight: '100dvh',
        boxSizing: 'border-box',
        ...forestGround,
        fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
        color: cream,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div style={{ padding: '16px 16px 12px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {/* owner, 2026-12-10 (mockups/collection-layout.html, A): the full title, the season on the right, the species
            counter as a progress strip with its unit, and the 5 kinds as equal parts that never run off the screen */}
        <div style={{ ...PAGE_HEADER_ROW, position: 'relative' }}>
          <HomeButton />
          <h1 style={PAGE_TITLE}>{t('collection_my_cards')}</h1>
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={seasonOpen}
            onClick={() => setSeasonOpen((o) => !o)}
            style={{ ...goldPill, flexShrink: 0, height: 48, padding: '0 14px', borderRadius: 999, color: INK, fontFamily: ff, fontWeight: 800, fontSize: 16, whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}
          >
            {seasonName}
            <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 8l8 8 8-8" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
            </svg>
          </button>
          {seasonOpen ? (
            <ul
              role="listbox"
              aria-label={t('collection_season_n', { n: '' }).trim()}
              style={{ ...goldPill, position: 'absolute', zIndex: 5, right: 0, top: 54, margin: 0, padding: 6, listStyle: 'none', borderRadius: 16, minWidth: 160 }}
            >
              {picker.map(({ id: n, name }) => (
                <li key={n} role="option" aria-selected={n === current}>
                  <button
                    type="button"
                    onClick={() => {
                      setSeason(n);
                      setSeasonOpen(false);
                    }}
                    style={{ boxSizing: 'border-box', width: '100%', minHeight: 48, padding: '0 12px', border: 'none', borderRadius: 10, background: n === current ? lineOnCream : 'transparent', boxShadow: n === current ? `inset 5px 0 0 ${buttonGreen}` : 'none', color: INK, fontFamily: ff, fontWeight: 800, fontSize: 16, textAlign: 'left', cursor: 'pointer' }}
                  >
                    {n === current ? seasonName : name}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div
          role="group"
          aria-label={t('collection_collected')}
          style={{ ...goldPill, display: 'flex', alignItems: 'center', gap: 12, padding: '10px 14px', borderRadius: 20, color: INK }}
        >
          <span style={{ fontWeight: 800, fontSize: 16, whiteSpace: 'nowrap' }}>{t('collection_collected')}</span>
          <span aria-hidden="true" style={{ flex: 1, minWidth: 30, height: 12, borderRadius: 999, background: lineOnCream, overflow: 'hidden' }}>
            <span style={{ display: 'block', height: '100%', width: `${species.length ? Math.max(4, (owned / species.length) * 100) : 0}%`, borderRadius: 999, background: `linear-gradient(90deg, ${lime}, ${buttonGreen})`, transition: 'width .6s ease-out' }} />
          </span>
          <span style={{ fontWeight: 800, fontSize: 20, color: INK, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{data ? t('collection_species_of', { n: fmtNum(owned), total: fmtNum(species.length) }) : '–'}</span>
        </div>

        <div ref={tabsRef} role="tablist" aria-label={t('collection_card_type')} style={{ display: tabRows === 1 ? 'flex' : 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: TAB_GAP, paddingBottom: 3 }}>
          {TABS.map((id) => {
            const on = tab === id;
            const list = cards.filter(IN_TAB[id]);
            const got = list.filter((c) => c.owned).length;
            const count = id === 'secret' && got === 0 ? '?' : `${fmtNum(got)}/${fmtNum(list.length)}`;
            const name = id === 'secret' ? t('collection_secret') : t(TAB_LABEL[id]);
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                aria-label={`${name} ${count}`}
                onClick={() => setTab(id)}
                style={{ flex: '1 1 0', minWidth: tabRows === 1 ? 'max-content' : 0, minHeight: 56, padding: '4px 3px', border: `3px solid ${gold}`, boxSizing: 'border-box', borderRadius: 14, background: on ? buttonGreen : cream, boxShadow: on ? `0 3px 0 ${goldDeep}, inset 0 -4px 0 ${gold}` : `0 3px 0 ${goldDeep}`, color: on ? cream : INK, fontFamily: ff, fontWeight: 800, fontSize: 16, lineHeight: 1.15, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
              >
                <span>{name}</span>
                <span style={{ fontWeight: 800, color: on ? cream : mutedOnCream }}>{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div
        ref={gridRef}
        role="tabpanel"
        style={{
          padding: '4px 16px 32px',
          display: 'grid',
          gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`,
          gap: `14px ${GAP_X}px`,
          alignContent: 'start',
          justifyItems: 'center',
        }}
      >
        {shown.map((c, i) => (
          <Tile key={c.template_id} c={c} i={i} w={cardW} />
        ))}
        {!data && !q.error ? [0, 1, 2, 3, 4, 5].map((i) => <TileSkeleton key={i} w={cardW} />) : null}
        {q.error && !data ? (
          <button
            type="button"
            onClick={() => q.refetch()}
            style={{
              ...secondaryButton,
              gridColumn: '1 / -1',
              marginTop: 40,
              height: 56,
              width: '100%',
              fontFamily: ff,
              fontSize: 18,
              cursor: 'pointer',
            }}
          >
            {t('common_try_again')}
          </button>
        ) : null}
      </div>
      <div style={{ flex: 1 }} />
      <TabBar active="cards" />
    </div>
  );
}

function Tile({ c, i, w }: { c: Card; i: number; w: number }) {
  const { t } = useTranslation();
  const enter = `rise__Collection .5s ease-out ${(i * 0.06).toFixed(2)}s both`;
  const box: CSSProperties = { position: 'relative', width: w, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, color: cream, textDecoration: 'none', animation: enter };
  const card: CSSProperties = { borderRadius: Math.round(w * 0.053), boxShadow: `0 3px 0 ${goldDeep}` };
  const label = (text: string, fs: number, fg: string) => (
    <span style={{ maxWidth: '100%', fontWeight: 800, fontSize: fs, lineHeight: 1.3, color: fg, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{text}</span>
  );

  if (!c.owned || c.id == null) {
    const name =
      c.station_id != null
        ? t('station_no_n', { n: c.station_id })
        : c.kind === 'secret'
          ? t('collection_secret')
          : (c.no ?? '');
    return (
      <div role="img" aria-label={`${name} ${t('collection_not_collected_yet')}`} style={box}>
        <span style={{ position: 'relative', display: 'block' }}>
          <PlantCard cardName={name} tier="common" side="cover" width={w} effects={false} style={{ ...card, filter: 'grayscale(.85) brightness(.8)', opacity: 0.7 }} />
          <span aria-hidden="true" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ width: 36, height: 36, borderRadius: '50%', background: creamA(0.92), border: `2px solid ${INK}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill={lineOnCream} stroke={mutedOnCream} strokeWidth="2.2" aria-hidden="true" style={{ animation: `wobble 3s ease-in-out ${(i * 0.3).toFixed(1)}s infinite` }}>
                <rect x="5" y="11" width="14" height="10" rx="2" />
                <path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" />
              </svg>
            </span>
          </span>
        </span>
        {label(name, 16, creamA(0.8))}
      </div>
    );
  }

  const hasAtk = c.atk != null && c.tier !== 'heritage';
  return (
    <Link to={P.card(c.id)} aria-label={hasAtk ? `${c.cardName} ATK ${fmtNum(c.atk!)}` : c.cardName} style={box}>
      <PlantCard {...plantCardProps(c)} width={w} effects={false} style={card} />
      {label(c.cardName, 16, cream)}
      {hasAtk ? label(`ATK ${fmtNum(c.atk!)}`, 16, gold) : null}
    </Link>
  );
}

function TileSkeleton({ w }: { w: number }) {
  return (
    <div aria-hidden="true" style={{ width: w, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
      <span className="bcq-skeleton" style={{ display: 'block', width: w, height: Math.round(w * CARD_RATIO), borderRadius: Math.round(w * 0.053), background: creamA(0.6) }} />
      <span className="bcq-skeleton" style={{ display: 'block', width: '70%', height: 21, borderRadius: 8, background: creamA(0.6) }} />
      <span className="bcq-skeleton" style={{ display: 'block', width: '45%', height: 21, borderRadius: 8, background: goldA(0.6) }} />
    </div>
  );
}
