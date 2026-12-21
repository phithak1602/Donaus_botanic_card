import type { Lang, SeasonMissingCard } from '@bcq/shared';
import { C, RADIUS, T, W } from '../_shared/ui';
import MissingLine from './MissingLine';

const LANGS: Lang[] = ['th', 'en', 'zh'];

export interface MissingListProps {
  stations: readonly number[];
  cards: readonly SeasonMissingCard[];
  onPick: (card: SeasonMissingCard) => void;
}

export default function MissingList({ stations, cards, onPick }: MissingListProps) {
  return (
    <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
      {stations.map((n) => (
        <li key={`s${n}`} style={{ padding: '12px 0', borderBottom: `1px solid ${C.rowLine}` }}>
          <div style={{ fontWeight: W.strong, color: C.ink }}>สถานี {n}</div>
          <div style={{ fontSize: T.sm, color: C.muted }}>ยังไม่มีพืช</div>
        </li>
      ))}
      {cards.map((card) => (
        <li key={card.id} style={{ borderBottom: `1px solid ${C.rowLine}` }}>
          <button
            type="button"
            className="admin-menu-row"
            onClick={() => onPick(card)}
            style={{
              display: 'block',
              width: 'calc(100% + 24px)',
              margin: '0 -12px',
              padding: 12,
              border: 0,
              borderRadius: RADIUS.sm,
              background: 'transparent',
              color: C.label,
              fontSize: T.md,
              lineHeight: 1.6,
              textAlign: 'left',
              cursor: 'pointer',
            }}
          >
            <span style={{ display: 'block', fontWeight: W.strong, color: C.ink }}>
              {card.station_id == null ? card.card_no : `สถานี ${card.station_id}`} {card.plant_name_th}
            </span>
            <span style={{ display: 'block', fontSize: T.sm, color: C.muted }}>
              {LANGS.map((lang) => (
                <MissingLine key={lang} missing={card.missing} lang={lang} />
              ))}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
