import { useTranslation } from 'react-i18next';
import type { TreeView } from '@bcq/shared';
import KeepWords from '@/components/KeepWords';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { buttonGreen, cream, forest, iconTile, leaf, listRow, mutedOnCream, primaryButton } from '@/theme/themeA';
import { loc } from './format';

const INK = forest;
const TREE_ICON = 'M12 20v-8M12 12c-3 0-6-2-6-6 3 0 6 2 6 6zM12 12c3 0 6-2 6-6-3 0-6 2-6 6z';

export interface TreeTileProps {
  tree: TreeView;
  onRedeem: () => void;
}

export default function TreeTile({ tree, onRedeem }: TreeTileProps) {
  const { t } = useTranslation();
  const lang = currentLang();
  const name = loc(tree.name, lang);
  const place = tree.pickup[lang] || tree.pickup.th || '';

  return (
    <div
      data-testid="tree-tile"
      lang={LANG_TAG[lang]}
      style={{
        ...listRow,
        position: 'relative',
        width: '100%',
        minWidth: 0,
        margin: 0,
        padding: '10px 12px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        textAlign: 'left',
        fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
        color: INK,
        animation: 'rise .5s ease-out .2s both',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span
          aria-hidden="true"
          style={{ ...iconTile(leaf), width: 52, height: 52, borderRadius: 16, overflow: 'hidden', color: cream }}
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={TREE_ICON} />
          </svg>
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 17, lineHeight: 1.6, overflowWrap: 'anywhere' }}>
            <KeepWords text={name} />
          </div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'baseline',
              gap: '0 10px',
              fontVariantNumeric: 'tabular-nums',
              lineHeight: 1.6,
            }}
          >
            <span style={{ fontWeight: 800, fontSize: 18, color: buttonGreen }}>
              {t('rewards_n_gp', { gp: fmtNum(tree.price_gp) })}
            </span>
            <span style={{ fontWeight: 700, fontSize: 15, color: mutedOnCream }}>
              {t('rewards_tree_left', { n: fmtNum(tree.left_today) })}
            </span>
          </div>
        </div>
      </div>
      <p
        data-testid="tree-pickup"
        style={{ margin: 0, minHeight: 24, fontWeight: 600, fontSize: 15, lineHeight: 1.6, color: mutedOnCream }}
      >
        {place ? <KeepWords text={t('rewards_tree_pickup', { place })} /> : null}
      </p>
      <div style={{ minHeight: 56, display: 'flex', alignItems: 'center' }}>
        {tree.block ? (
          <p
            data-testid="tree-block"
            style={{ margin: 0, flex: 1, fontWeight: 700, fontSize: 16, lineHeight: 1.6, color: INK }}
          >
            <KeepWords
              text={t(`rewards_tree_block_${tree.block}`, {
                gp: fmtNum(tree.missing_gp),
                total: fmtNum(tree.total),
              })}
            />
          </p>
        ) : (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={onRedeem}
            style={{
              ...primaryButton,
              width: '100%',
              height: 52,
              borderRadius: 16,
              padding: 0,
              fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
              fontSize: 19,
              cursor: 'pointer',
            }}
          >
            {t('rewards_tree_redeem')}
          </button>
        )}
      </div>
    </div>
  );
}
