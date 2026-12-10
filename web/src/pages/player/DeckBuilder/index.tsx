// DeckBuilder (/duel/deck) — design/screens/DeckBuilder.dc.html. GET /me/deck: 5 slots + the pool of duelable cards
// (main + explorer only, chosen by the server). Tap a pool card to add / remove it (a full deck swaps out a seedling
// first), tap a slot to take its card out; the "seedling loan" tile fills every empty slot (or clears them). Total
// ATK and habitat counts follow live. "Ready to duel!" saves with PUT /me/deck (empty slots are padded with
// seedlings, as the server does) and opens the random match. Leaving with unsaved changes asks first.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Navigate, useBlocker, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ELEMENTS, deckElements, type DeckResponse, type DuelCardView } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { useDeck, useSaveDeck } from '@/api/duel';
import { IMG } from '@/assets/manifest';
import { R } from '@/app/paths';
import { GameImage } from '@/components/GameImage';
import { LANG_TAG, currentLang, fmtNum } from '@/i18n';
import { routeForError } from '../Station/errors';
import { ELEMENT_BG, ELEMENT_KEY, SEEDLING_FRAME, duelCardImg, duelCardName, frameOf } from './duelCard';
import { BackButton, PAGE_HEADER_ROW, PAGE_TITLE } from '@/components/PageHeader';

const INK = '#1B3B2B';
const DARK = '#0E2419';
const CREAM = '#FFFDF8';
const POP = 'pop__DeckBuilder .45s cubic-bezier(.3,1.6,.5,1)';

/** selection: card ids in slot order, null = borrowed seedling; shorter than `turns` = empty slots */
type Sel = (number | null)[];

const pad = (s: Sel, n: number): Sel => [...s, ...Array<null>(Math.max(0, n - s.length)).fill(null)].slice(0, n);
const same = (a: Sel, b: Sel) => a.length === b.length && a.every((x, i) => x === b[i]);

const ERROR_KEY: Record<string, string> = {
  DECK_SIZE: 'deckbuilder_err_size',
  DECK_DUPLICATE: 'deckbuilder_err_duplicate',
  DECK_CARD_NOT_OWNED: 'deckbuilder_err_not_owned',
  DECK_CARD_NOT_DUELABLE: 'deckbuilder_err_not_duelable',
  OFFLINE: 'deckbuilder_err_offline',
};

export default function DeckBuilder() {
  const q = useDeck();
  const err = routeForError(q.error);
  if (err && err !== R.ErrOffline) return <Navigate to={err} replace />;
  return <Builder data={q.data} loading={q.isPending} failed={!!q.error && !q.data} retry={() => q.refetch()} />;
}

function Builder({ data, loading, failed, retry }: { data: DeckResponse | undefined; loading: boolean; failed: boolean; retry: () => void }) {
  const { t } = useTranslation();
  const lang = currentLang();
  const navigate = useNavigate();
  const save = useSaveDeck();
  const turns = data?.rules.turns ?? 5;
  const borrowedAtk = data?.rules.borrowed_atk ?? 300;

  const [sel, setSel] = useState<Sel | null>(null);
  const [notice, setNotice] = useState<{ kind: 'error' | 'info' | 'ok'; text: string } | null>(null);
  // first load (and a refetch while nothing was changed) sets the selection from the server
  const serverIds = data?.card_ids;
  const [synced, setSynced] = useState<(number | null)[] | undefined>(undefined);
  if (serverIds && serverIds !== synced) {
    setSynced(serverIds);
    if (sel == null || (synced && same(pad(sel, turns), pad(synced, turns)))) setSel([...serverIds]);
  }
  const cur: Sel = sel ?? [];

  const byId = useMemo(() => new Map((data?.pool ?? []).map((c) => [c.card_id, c])), [data?.pool]);
  const seedling: DuelCardView = { card_id: null, seedling: true, template_id: null, kind: null, name: null, sci: null, no: null, art: null, tier: null, atk: borrowedAtk, element: null };
  const cards = cur.map((id) => (id == null ? seedling : byId.get(id))).filter((c): c is DuelCardView => !!c);
  const total = cards.reduce((n, c) => n + c.atk, 0);
  const elements = deckElements(cards);
  const dirty = !!data && sel != null && !same(pad(sel, turns), pad(data.card_ids, turns));

  // unsaved-changes guard (in-app navigation + closing the tab)
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const leaving = useRef(false);
  const blocker = useBlocker(() => dirtyRef.current && !leaving.current);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  function toggle(c: DuelCardView) {
    setNotice(null);
    const id = c.card_id!;
    if (cur.includes(id)) return setSel(cur.filter((x) => x !== id));
    if (cur.length < turns) return setSel([...cur, id]);
    const seed = cur.indexOf(null);
    if (seed >= 0) return setSel(cur.map((x, i) => (i === seed ? id : x)));
    setNotice({ kind: 'info', text: t('deckbuilder_full') });
  }
  const hasSeedling = cur.includes(null);
  function toggleSeedlings() {
    setNotice(null);
    setSel(hasSeedling ? cur.filter((x) => x != null) : pad(cur, turns));
  }
  const removeSlot = (i: number) => {
    setNotice(null);
    setSel(cur.filter((_, k) => k !== i));
  };

  async function persist(): Promise<boolean> {
    if (!data) return false;
    if (!dirty && data.saved) return true;
    setNotice({ kind: 'info', text: t('deckbuilder_saving') });
    try {
      const r = await save.mutateAsync({ card_ids: pad(cur, turns) });
      setSel([...r.card_ids]);
      setNotice({ kind: 'ok', text: t('deckbuilder_saved') });
      return true;
    } catch (e) {
      const code = isApiError(e) ? e.code : '';
      const route = routeForError(e);
      if (route && route !== R.ErrOffline) {
        leaving.current = true;
        navigate(route, { replace: true });
        return false;
      }
      // a card that was traded away / is not duelable any more: take it out so the next save can pass
      const bad = isApiError(e) ? (e.details as { card_id?: number } | undefined)?.card_id : undefined;
      if (bad != null && (code === 'DECK_CARD_NOT_OWNED' || code === 'DECK_CARD_NOT_DUELABLE')) setSel(cur.filter((x) => x !== bad));
      setNotice({ kind: 'error', text: t(ERROR_KEY[code] ?? 'deckbuilder_err_generic', { n: turns }) });
      return false;
    }
  }

  async function ready() {
    if (save.isPending) return;
    if (await persist()) {
      leaving.current = true;
      navigate(R.DuelMatching);
    }
  }

  const slots = Array.from({ length: turns }, (_, i) => cards[i]);
  const noCards = !!data && data.pool.length === 0;

  return (
    <div lang={LANG_TAG[lang]} style={{ width: '100%', maxWidth: 480, margin: '0 auto', minHeight: '100dvh', boxSizing: 'border-box', background: INK, fontFamily: "Prompt, 'Noto Sans SC', sans-serif", color: '#F7F2E6', display: 'flex', flexDirection: 'column', padding: '16px 16px 26px', gap: 14 }}>
      <div style={PAGE_HEADER_ROW}>
        <BackButton to={R.DuelLobby} />
        <h1 style={PAGE_TITLE}>{t('duellobby_deck_n', { n: sel ? cur.length : '–', max: turns })}</h1>
        <span role="status" aria-label={t('deckbuilder_total_aria', { atk: fmtNum(total, 'en') })} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 46, padding: '0 14px', borderRadius: 999, background: '#E8C95A', color: INK, border: `3px solid ${DARK}`, boxSizing: 'border-box', fontWeight: 900, fontSize: 20 }}>
          <img src={IMG.swords} alt="" aria-hidden="true" style={{ width: 26, height: 26, objectFit: 'contain', animation: 'clash__DeckBuilder 1.4s ease-in-out infinite' }} />
          {fmtNum(total, 'en')}
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${turns}, minmax(0, 1fr))`, gap: 6 }}>
        {slots.map((c, i) =>
          c ? (
            <button
              key={`${i}-${c.card_id ?? 's'}`}
              type="button"
              onClick={() => removeSlot(i)}
              aria-label={t('deckbuilder_remove_aria', { name: duelCardName(c, t, lang) })}
              style={{ position: 'relative', display: 'block', width: '100%', height: 96, margin: 0, padding: 0, borderRadius: 12, border: `3px solid ${frameOf(c)}`, background: CREAM, overflow: 'hidden', boxSizing: 'border-box', animation: `${POP} ${(i * 0.08).toFixed(2)}s both` }}
            >
              <GameImage src={duelCardImg(c)} alt="" style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: 62, objectFit: 'cover', display: 'block' }} />
              <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 13, color: INK, background: frameOf(c) }}>{fmtNum(c.atk, 'en')}</span>
            </button>
          ) : (
            <div key={`${i}-empty`} role="img" aria-label={t('deckbuilder_empty_slot', { atk: fmtNum(borrowedAtk, 'en') })} style={{ position: 'relative', height: 96, borderRadius: 12, border: '3px dashed #5D7768', background: 'transparent', overflow: 'hidden', boxSizing: 'border-box' }}>
              <span aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 13, color: '#CFE0D2' }}>+</span>
            </div>
          ),
        )}
      </div>

      <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
        {ELEMENTS.map((e) => (
          <span key={e} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 36, padding: '0 12px', borderRadius: 999, background: ELEMENT_BG[e], border: `2px solid ${DARK}`, fontWeight: 900, fontSize: 16, opacity: elements[e] ? 1 : 0.55 }}>
            {t(ELEMENT_KEY[e], { n: fmtNum(elements[e]) })}
          </span>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        {(data?.pool ?? []).map((c, i) => (
          <PoolTile key={c.card_id} card={c} on={cur.includes(c.card_id)} index={i} name={duelCardName(c, t, lang)} onClick={() => toggle(c)} />
        ))}
        {data ? <PoolTile card={seedling} on={hasSeedling} index={data.pool.length} name={t('common_seedling_loan')} label={t('deckbuilder_seedling_aria', { atk: fmtNum(borrowedAtk, 'en') })} onClick={toggleSeedlings} /> : null}
      </div>

      {noCards ? <p style={{ margin: 0, textAlign: 'center', fontWeight: 700, fontSize: 16, color: '#CFE0D2' }}>{t('deckbuilder_no_cards')}</p> : null}
      {loading ? <p style={{ margin: 0, textAlign: 'center', fontWeight: 700, fontSize: 16, color: '#CFE0D2' }}>{t('me_loading')}</p> : null}
      {failed ? (
        <button type="button" onClick={retry} style={{ height: 52, borderRadius: 18, border: `3px solid ${DARK}`, boxShadow: `0 4px 0 ${DARK}`, background: CREAM, color: INK, fontWeight: 900, fontSize: 17 }}>
          {t('me_load_failed')} {t('common_try_again')}
        </button>
      ) : null}
      <p role="status" aria-live="polite" style={{ margin: 0, textAlign: 'center', fontWeight: 800, fontSize: 16, color: notice?.kind === 'error' ? '#F6C9BE' : notice?.kind === 'ok' ? '#BFE3B4' : '#CFE0D2' }}>
        {notice?.text}
      </p>

      <button
        type="button"
        onClick={ready}
        disabled={!data || save.isPending}
        style={{ position: 'relative', overflow: 'hidden', marginTop: 'auto', display: 'flex', justifyContent: 'center', alignItems: 'center', height: 70, boxSizing: 'content-box', padding: 0, borderRadius: 22, background: '#C8553D', border: `3px solid ${DARK}`, boxShadow: `0 7px 0 ${DARK}`, color: '#FFFFFF', fontWeight: 900, fontSize: 28, textShadow: '0 2px 0 #7A2E20', animation: 'pulse 1.4s ease-in-out infinite', opacity: !data ? 0.6 : 1 }}
      >
        <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, width: '40%', background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent)', animation: 'shine 2.4s ease-in-out infinite' }} />
        {save.isPending ? t('deckbuilder_saving') : t('deckbuilder_ready_to_duel')}
      </button>

      {blocker.state === 'blocked' ? (
        <UnsavedSheet
          saving={save.isPending}
          onSave={async () => {
            if (await persist()) {
              leaving.current = true;
              blocker.proceed();
            } else blocker.reset();
          }}
          onDiscard={() => {
            leaving.current = true;
            blocker.proceed();
          }}
          onStay={() => blocker.reset()}
        />
      ) : null}
    </div>
  );
}

function PoolTile({ card: c, on, index, name, label, onClick }: { card: DuelCardView; on: boolean; index: number; name: string; label?: string; onClick: () => void }) {
  const frame = c.seedling ? SEEDLING_FRAME : frameOf(c);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      aria-label={label ?? `${name} ATK ${c.atk}`}
      style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10, height: 72, padding: '6px 10px 6px 6px', borderRadius: 18, border: `3px solid ${on ? '#E8C95A' : DARK}`, background: CREAM, boxShadow: `0 4px 0 ${DARK}`, textAlign: 'left', fontFamily: "Prompt, 'Noto Sans SC'", color: INK, animation: on ? `glow__DeckBuilder 2s ease-in-out ${(index * 0.2).toFixed(1)}s infinite` : 'none' }}
    >
      <span style={{ width: 54, height: 54, flexShrink: 0, borderRadius: 12, overflow: 'hidden', background: CREAM, border: `3px solid ${frame}`, boxSizing: 'border-box' }}>
        <GameImage src={duelCardImg(c)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </span>
      <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', lineHeight: 1.15 }}>
        <span style={{ fontWeight: 800, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
        <span style={{ fontWeight: 900, fontSize: 19 }}>{c.atk.toLocaleString('en-US')}</span>
      </span>
      <span aria-hidden="true" style={{ position: 'absolute', right: -8, top: -8, width: 28, height: 28, borderRadius: '50%', background: '#2F7D4A', border: `3px solid ${DARK}`, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: on ? 1 : 0, animation: on ? 'pop__DeckBuilder .4s cubic-bezier(.3,1.6,.5,1) both' : 'none' }}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round">
          <path d="M5 12l5 5 9-10" />
        </svg>
      </span>
    </button>
  );
}

function UnsavedSheet({ saving, onSave, onDiscard, onStay }: { saving: boolean; onSave: () => void; onDiscard: () => void; onStay: () => void }) {
  const { t } = useTranslation();
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onStay();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onStay]);
  const btn = (bg: string, fg: string): CSSProperties => ({ height: 56, borderRadius: 18, border: `3px solid ${DARK}`, boxShadow: `0 4px 0 ${DARK}`, background: bg, color: fg, fontWeight: 900, fontSize: 18 });
  return (
    <div role="presentation" onClick={onStay} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(14, 36, 25, 0.7)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="deck-unsaved-title"
        aria-describedby="deck-unsaved-body"
        onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 480, boxSizing: 'border-box', background: CREAM, color: INK, borderRadius: '26px 26px 0 0', border: `3px solid ${DARK}`, borderBottom: 'none', padding: '20px 16px calc(20px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 12, animation: 'rise .3s ease-out both' }}
      >
        <h2 id="deck-unsaved-title" style={{ margin: 0, fontWeight: 900, fontSize: 22 }}>{t('deckbuilder_unsaved_title')}</h2>
        <p id="deck-unsaved-body" style={{ margin: 0, fontWeight: 700, fontSize: 16, color: '#55685C' }}>{t('deckbuilder_unsaved_body')}</p>
        <button ref={first} type="button" disabled={saving} onClick={onSave} style={btn('#2F7D4A', '#FFFFFF')}>
          {saving ? t('deckbuilder_saving') : t('deckbuilder_save_leave')}
        </button>
        <button type="button" onClick={onDiscard} style={btn('#F6C9BE', INK)}>
          {t('deckbuilder_discard')}
        </button>
        <button type="button" onClick={onStay} style={btn('#E4EFE3', INK)}>
          {t('deckbuilder_stay')}
        </button>
      </div>
    </div>
  );
}
