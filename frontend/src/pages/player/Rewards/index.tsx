// Rewards (/rewards) — design/screens/Rewards.dc.html. GET /rewards: GP usable now (= baht), the discount stepper
// (min/step from the rules, top = the server's largest choice; 04 §8) → POST /redemptions {kind:'discount'} → RedeemQR,
// reward items (tap → POST /redemptions {kind:'item'}; locked when the server says not available), links to GPHistory
// and ShopList. A QR made earlier and still valid shows as a link back to it.
// Owner, 2026-12-08: "too big, fills the page": a smaller layout than the design (balance strip, stepper,
// prize tiles with their names), the two parts under small headings, so the page breathes above the tab bar.
import { useCallback, useRef, useState, type CSSProperties } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { playSound } from '@/games/_shared/sound';
import { gpToBaht, type OwnedWallpaper, type RewardItemView, type RewardKind, type TreeView } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { useCreateRedemption, useRedeemWallpaper, useRewards } from '@/api/rewards';
import { IMG } from '@/assets/manifest';
import { P, R } from '@/app/paths';
import { GameImage } from '@/components/GameImage';
import { TabBar } from '@/components/TabBar';
import { HomeButton } from '@/components/HomeButton';
import KeepWords from '@/components/KeepWords';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { routeForError } from '../Station/errors';
import { defaultGp, discountBounds, loc, snapGp } from './format';
import { PAGE_HEADER_ROW, PAGE_TITLE } from '@/components/PageHeader';
import { MyWallpapers } from './MyWallpapers';
import TreeTile from './TreeTile';
import { RewardSheet } from './RewardSheet';
import { WallpaperDone, WallpaperSheet } from './WallpaperSheet';
import {
  buttonGreen,
  cream,
  creamA,
  forest,
  forestGround,
  gold,
  goldDeep,
  goldPill,
  goldRim,
  goldRimInner,
  iconTile,
  leaf,
  lime,
  lineOnCream,
  listRow,
  mutedOnCream,
  primaryButton,
  purple,
  saleRed,
  secondaryButton,
} from '@/theme/themeA';

const INK = forest;
const ff = "Prompt, 'Noto Sans SC'";

/** Icon + colour of a reward tile (design icons): by the kind set in AdminShops, else picked from the English name. */
const ITEM_LOOK: { kind: RewardKind; re: RegExp; fill: string; icon: string }[] = [
  { kind: 'wallpaper', re: /wallpaper|sticker/i, fill: lime, icon: 'M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4' },
  { kind: 'drink', re: /drink|coffee|tea/i, fill: purple, icon: 'M6 8h12l-1.5 12h-9zM5 8h14M9 8l1-5h4' },
  {
    kind: 'discount',
    re: /%|off/i,
    fill: gold,
    icon: 'M5 19 19 5M7 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  },
  {
    kind: 'seeds',
    re: /seed|plant/i,
    fill: leaf,
    icon: 'M12 20v-8M12 12c-3 0-6-2-6-6 3 0 6 2 6 6zM12 12c3 0 6-2 6-6-3 0-6 2-6 6z',
  },
  {
    kind: 'tree',
    re: /tree|sapling/i,
    fill: leaf,
    icon: 'M12 20v-8M12 12c-3 0-6-2-6-6 3 0 6 2 6 6zM12 12c3 0 6-2 6-6-3 0-6 2-6 6z',
  },
  { kind: 'card', re: /card|pin/i, fill: lime, icon: 'M7 3h10v18H7zM10 7h4M10 17h4' },
];
const ITEM_DEFAULT = { fill: gold, icon: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0' };
const lookOf = (w: RewardItemView) =>
  w.kind
    ? (ITEM_LOOK.find((l) => l.kind === w.kind) ?? ITEM_DEFAULT)
    : (ITEM_LOOK.find((l) => l.re.test(w.name.en ?? w.name.th ?? '')) ?? ITEM_DEFAULT);

const heading: CSSProperties = { margin: '8px 4px -2px', fontWeight: 800, fontSize: 20, lineHeight: 1.4, color: cream };

const ERR_KEYS = [
  'REDEEM_MIN',
  'REDEEM_STEP',
  'GP_NOT_ENOUGH',
  'REWARD_NOT_FOUND',
  'REWARD_OUT_OF_STOCK',
  'REWARD_CHANGED',
  'DISCOUNT_OFF',
  'RATE_LIMITED',
  'OFFLINE',
];

const TREE_ERR_KEYS = ['TREE_ALL_GIVEN', 'TREE_SOLD_OUT_TODAY', 'TREE_PHONE_LIMIT', 'TREE_REVIEW_PENDING'];

const treeAsItem = (tree: TreeView): RewardItemView => ({
  id: tree.reward_id,
  name: tree.name,
  cost_gp: tree.price_gp,
  stock: null,
  available: tree.block === null,
  shop: null,
  image: null,
  kind: 'tree',
  owned: false,
});

const pillLink: CSSProperties = {
  ...goldPill,
  flexShrink: 0,
  height: 48,
  padding: '0 12px',
  borderRadius: 999,
  color: INK,
  display: 'inline-flex',
  alignItems: 'center',
  fontWeight: 800,
  fontSize: 15,
};
const stepBtn: CSSProperties = {
  width: 52,
  height: 52,
  flexShrink: 0,
  padding: 0,
  borderRadius: 16,
  border: `3px solid ${gold}`,
  background: buttonGreen,
  boxShadow: `0 3px 0 ${INK}`,
  fontSize: 28,
  fontWeight: 800,
  color: cream,
  lineHeight: 1,
  fontFamily: 'Arial, sans-serif',
  cursor: 'pointer',
};

export default function Rewards() {
  const { t } = useTranslation();
  const lang = currentLang();
  const nav = useNavigate();
  const q = useRewards();
  const create = useCreateRedemption();
  const take = useRedeemWallpaper();
  const taking = useRef(false);
  const [won, setWon] = useState<OwnedWallpaper | null>(null);
  const [pick, setPick] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  /** reward whose details are open (bottom sheet) */
  const [openId, setOpenId] = useState<number | null>(null);
  const [treeOpen, setTreeOpen] = useState(false);
  const data = q.data;
  const closeSheet = useCallback(() => {
    setOpenId(null);
    setTreeOpen(false);
    setWon(null);
    setErr(null);
  }, []);

  const errRoute = q.error ? routeForError(q.error) : null;
  if (errRoute && errRoute !== R.ErrOffline) return <Navigate to={errRoute} replace />;

  const bounds = data ? discountBounds(data) : { min: 500, step: 100, max: 0 };
  const gp = data ? (pick == null ? defaultGp(data) : snapGp(pick, bounds)) : 0;
  const can = gp > 0;
  const baht = data ? gpToBaht(gp, data.rate) : 0;

  const showError = (e: unknown, forTree = false) => {
    const route = routeForError(e);
    if (route && route !== R.ErrOffline && route !== R.ErrNotFound) {
      nav(route);
      return null;
    }
    if (forTree && isApiError(e) && TREE_ERR_KEYS.includes(e.code)) {
      setErr(t(`rewards_tree_block_${e.code}`, { total: fmtNum(data?.tree?.total ?? 0) }));
      return e.code;
    }
    const code = isApiError(e) && ERR_KEYS.includes(e.code) ? e.code : 'generic';
    setErr(t(`rewards_err_${code}`, { min: fmtNum(bounds.min), step: fmtNum(bounds.step) }));
    return code;
  };

  const redeem = (body: Parameters<typeof create.mutate>[0], forTree = false) => {
    if (create.isPending) return;
    setErr(null);
    create.mutate(body, {
      onSuccess: (r) => {
        playSound('coin');
        nav(P.redeem(r.token));
      },
      onError: (e) => {
        if (showError(e, forTree) !== 'OFFLINE') q.refetch();
      },
    });
  };

  const redeemWallpaper = (item: RewardItemView) => {
    if (taking.current) return;
    taking.current = true;
    setErr(null);
    take.mutate(
      { reward_id: item.id, cost_gp: item.cost_gp },
      {
        onSuccess: (r) => {
          playSound('coin');
          setWon(r);
        },
        onError: (e) => showError(e),
        onSettled: () => {
          taking.current = false;
        },
      },
    );
  };

  const pending = data?.pending[0];
  const items = (data?.items ?? []).filter((w) => !w.owned);
  const showDiscount = data?.discount_on !== false;
  const nothing = data?.discount_on === false && !items.length;
  const tree = data?.tree ?? null;
  const open = openId == null ? null : (data?.items.find((w) => w.id === openId) ?? null);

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
        color: INK,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div style={{ padding: '16px 14px 0', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={PAGE_HEADER_ROW}>
          <HomeButton />
          <h1 style={{ ...PAGE_TITLE, color: gold }}>{t('common_rewards')}</h1>
          <Link to={R.GPHistory} style={pillLink}>
            {t('rewards_history')}
          </Link>
          <Link to={R.ShopList} style={{ ...pillLink, marginLeft: -4 }}>
            {t('rewards_shops')}
          </Link>
        </div>

        <div style={{ ...goldRim(26), position: 'relative', minHeight: 112 }}>
          <div
            style={{
              ...goldRimInner(26),
              position: 'relative',
              minHeight: 104,
              boxSizing: 'border-box',
              background: cream,
              padding: '0 130px 0 16px',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
            }}
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <img
                key={i}
                src={IMG.coin}
                alt=""
                aria-hidden="true"
                style={{
                  width: 14,
                  height: 14,
                  objectFit: 'contain',
                  position: 'absolute',
                  left: 80 + i * 46,
                  top: -20,
                  opacity: 0.8,
                  animation: `coin-fall ${2.2 + (i % 3) * 0.4}s linear ${-(i * 0.5)}s infinite`,
                }}
              />
            ))}
            <img
              src={IMG.coin}
              alt=""
              aria-hidden="true"
              style={{ width: 44, height: 44, objectFit: 'contain', position: 'relative', flexShrink: 0 }}
            />
            <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 800,
                  fontSize: 36,
                  lineHeight: 1.2,
                  color: INK,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {data ? fmtNum(data.available) : '–'}
              </div>
              <div
                style={{
                  fontWeight: 700,
                  fontSize: 16,
                  lineHeight: 1.6,
                  minHeight: '1.6em',
                  color: mutedOnCream,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {showDiscount ? t('rewards_gp_baht', { baht: data ? fmtNum(data.available_baht) : '–' }) : null}
              </div>
            </div>
          </div>
          <GameImage
            src={IMG.mascot_chompu}
            alt={t('common_chompoonut')}
            style={{
              position: 'absolute',
              right: 8,
              bottom: 4,
              width: 116,
              height: 116,
              objectFit: 'contain',
              objectPosition: 'bottom',
              animation: 'bob 2s ease-in-out infinite',
            }}
          />
        </div>

        {pending ? (
          <Link
            to={P.redeem(pending.token)}
            style={{
              ...goldPill,
              display: 'flex',
              alignItems: 'center',
              minHeight: 48,
              padding: '6px 14px',
              borderRadius: 16,
              color: INK,
              fontWeight: 800,
              fontSize: 16,
              lineHeight: 1.4,
            }}
          >
            {t('rewards_pending_qr', {
              what:
                pending.kind === 'discount'
                  ? t('rewards_save_baht', { baht: fmtNum(pending.baht ?? 0) })
                  : loc(pending.reward?.name, lang),
            })}
          </Link>
        ) : null}

        {nothing ? (
          <div
            role="status"
            style={{
              ...listRow,
              padding: '20px 16px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 4,
              textAlign: 'center',
              animation: 'rise .5s ease-out .1s both',
            }}
          >
            <p style={{ margin: 0, fontWeight: 800, fontSize: 20, lineHeight: 1.4 }}>{t('rewards_none_title')}</p>
            <p style={{ margin: 0, fontWeight: 700, fontSize: 16, lineHeight: 1.6, color: mutedOnCream }}>
              <KeepWords text={t('rewards_none_hint')} />
            </p>
          </div>
        ) : null}

        {showDiscount ? (
          <>
            <h2 style={heading}>{t('rewards_discount_title')}</h2>
            <div
              style={{
                ...listRow,
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                animation: 'rise .5s ease-out .1s both',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setPick(Math.max(bounds.min, gp - bounds.step))}
                  disabled={!can || gp <= bounds.min}
                  aria-label={t('rewards_minus_gp', { gp: fmtNum(bounds.step) })}
                  style={{ ...stepBtn, opacity: !can || gp <= bounds.min ? 0.5 : 1 }}
                >
                  −
                </button>
                <div aria-live="polite" style={{ textAlign: 'center', minWidth: 0 }}>
                  {data && !can ? (
                    <div
                      style={{
                        fontWeight: 800,
                        fontSize: 16,
                        lineHeight: 1.4,
                        padding: '0 4px',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {t('rewards_below_min', {
                        gp: fmtNum(Math.max(0, bounds.min - data.available)),
                        min: fmtNum(bounds.min),
                      })}
                    </div>
                  ) : (
                    <>
                      <div
                        style={{
                          fontWeight: 800,
                          fontSize: 26,
                          lineHeight: 1.3,
                          color: saleRed,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {t('rewards_save_baht', { baht: fmtNum(baht) })}
                      </div>
                      <div
                        style={{
                          fontWeight: 700,
                          fontSize: 16,
                          color: mutedOnCream,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {t('rewards_n_gp', { gp: fmtNum(gp) })}
                      </div>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setPick(Math.min(bounds.max, gp + bounds.step))}
                  disabled={!can || gp >= bounds.max}
                  aria-label={t('rewards_plus_gp', { gp: fmtNum(bounds.step) })}
                  style={{ ...stepBtn, opacity: !can || gp >= bounds.max ? 0.5 : 1 }}
                >
                  +
                </button>
              </div>
              <button
                type="button"
                onClick={() => redeem({ kind: 'discount', gp })}
                disabled={!can || create.isPending}
                aria-describedby="rewards-bill-rule"
                style={{
                  ...primaryButton,
                  position: 'relative',
                  overflow: 'hidden',
                  display: 'flex',
                  justifyContent: 'center',
                  alignItems: 'center',
                  padding: 0,
                  height: 52,
                  borderRadius: 16,
                  ...(can
                    ? null
                    : {
                        background: lineOnCream,
                        color: mutedOnCream,
                        border: `3px solid ${lineOnCream}`,
                        boxShadow: 'none',
                      }),
                  fontFamily: ff,
                  fontSize: 19,
                  animation: can ? 'pulse 1.6s ease-in-out infinite' : undefined,
                }}
              >
                {can ? (
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      left: 0,
                      width: '40%',
                      background: `linear-gradient(105deg, transparent, ${creamA(0.45)}, transparent)`,
                      animation: 'shine 2.4s ease-in-out infinite',
                    }}
                  />
                ) : null}
                {t('rewards_use_discount')}
              </button>
              <span id="rewards-bill-rule" className="sr-only">
                {t('rewards_max_bill', { pct: data?.rules.max_percent_of_bill ?? 50 })}
              </span>
              {err && !open && !treeOpen ? (
                <p
                  role="alert"
                  style={{ margin: 0, textAlign: 'center', fontWeight: 800, fontSize: 16, color: saleRed }}
                >
                  {err}
                </p>
              ) : null}
              {q.error && !data ? (
                <button
                  type="button"
                  onClick={() => q.refetch()}
                  style={{ ...secondaryButton, height: 48, borderRadius: 16, fontWeight: 800, fontSize: 17 }}
                >
                  {t('common_try_again')}
                </button>
              ) : null}
            </div>
          </>
        ) : null}

        {items.length || tree ? <h2 style={heading}>{t('rewards_items_title')}</h2> : null}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {tree ? (
            <TreeTile
              tree={tree}
              onRedeem={() => {
                setErr(null);
                setTreeOpen(true);
              }}
            />
          ) : null}
          {items.map((w, i) => {
            const look = lookOf(w);
            const name = loc(w.name, lang);
            const cost = fmtNum(w.cost_gp);
            return (
              <button
                key={w.id}
                type="button"
                aria-haspopup="dialog"
                data-testid="reward-tile"
                onClick={() => {
                  setErr(null);
                  setOpenId(w.id);
                }}
                aria-label={t(w.available ? 'rewards_item_aria' : 'rewards_item_locked_aria', { name, gp: cost })}
                title={name}
                style={{
                  ...listRow,
                  position: 'relative',
                  width: '100%',
                  minWidth: 0,
                  minHeight: 72,
                  margin: 0,
                  padding: '10px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  textAlign: 'left',
                  fontFamily: ff,
                  animation: `rise .5s ease-out ${(0.2 + i * 0.08).toFixed(2)}s both`,
                  cursor: 'pointer',
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    ...iconTile(w.image ? cream : look.fill),
                    width: 52,
                    height: 52,
                    borderRadius: 16,
                    overflow: 'hidden',
                    color: look.fill === leaf || look.fill === purple ? cream : INK,
                  }}
                >
                  {w.image ? (
                    <img
                      src={w.image}
                      alt=""
                      style={
                        w.kind === 'wallpaper'
                          ? { width: '100%', height: '100%', objectFit: 'cover' }
                          : { width: 40, height: 40, objectFit: 'contain' }
                      }
                    />
                  ) : (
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
                      <path d={look.icon} />
                    </svg>
                  )}
                </span>
                <span
                  aria-hidden="true"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    overflow: 'hidden',
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflowWrap: 'anywhere',
                    fontWeight: 700,
                    fontSize: 17,
                    lineHeight: 1.4,
                  }}
                >
                  <KeepWords text={name} />
                </span>
                <span
                  style={{
                    minWidth: 96,
                    height: 48,
                    flexShrink: 0,
                    padding: '0 10px',
                    boxSizing: 'border-box',
                    borderRadius: 14,
                    background: w.available ? buttonGreen : lineOnCream,
                    color: w.available ? cream : mutedOnCream,
                    border: `2px solid ${w.available ? INK : goldDeep}`,
                    boxShadow: `0 3px 0 ${w.available ? INK : goldDeep}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 800,
                    fontSize: 16,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {t('rewards_n_gp', { gp: cost })}
                </span>
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    right: -7,
                    top: -7,
                    width: 26,
                    height: 26,
                    borderRadius: '50%',
                    background: INK,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: w.available ? 0 : 1,
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill={gold} aria-hidden="true">
                    <rect x="5" y="11" width="14" height="10" rx="2" />
                    <path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke={gold} strokeWidth="2.5" />
                  </svg>
                </span>
              </button>
            );
          })}
        </div>
        {data?.wallpapers.length ? <MyWallpapers wallpapers={data.wallpapers} /> : null}
      </div>
      <div style={{ flex: 1, minHeight: 34 }} />
      <TabBar active="rewards" />
      {won ? <WallpaperDone wallpaper={won} onClose={closeSheet} /> : null}
      {open && data && !won && open.kind === 'wallpaper' ? (
        <WallpaperSheet
          item={open}
          name={loc(open.name, lang)}
          available={data.available}
          busy={take.isPending}
          error={err}
          onConfirm={() => redeemWallpaper(open)}
          onClose={closeSheet}
        />
      ) : null}
      {treeOpen && tree && data ? (
        <RewardSheet
          item={treeAsItem(tree)}
          name={loc(tree.name, lang)}
          look={lookOf(treeAsItem(tree))}
          available={data.available}
          tokenMinutes={tree.qr_minutes}
          busy={create.isPending}
          error={err}
          onConfirm={() => redeem({ kind: 'item', reward_id: tree.reward_id }, true)}
          onClose={closeSheet}
        />
      ) : null}
      {open && data && open.kind !== 'wallpaper' ? (
        <RewardSheet
          item={open}
          name={loc(open.name, lang)}
          look={lookOf(open)}
          available={data.available}
          tokenMinutes={data.rules.token_minutes}
          busy={create.isPending}
          error={err}
          onConfirm={() => redeem({ kind: 'item', reward_id: open.id })}
          onClose={closeSheet}
        />
      ) : null}
    </div>
  );
}
