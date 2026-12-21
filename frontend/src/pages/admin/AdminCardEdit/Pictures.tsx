import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { AdminCardTemplate, AdminGameItem, GameAssetNeed, GameId } from '@bcq/shared';
import { CARD_ART_SIZE, GAME_ITEMS_MAX, STUDIO_ASSET_GAMES } from '@bcq/shared';
import { cardArt } from '@/assets/manifest';
import { useCardImage, useRemoveCardImage } from '@/api/adminCards';
import Choice from '../_shared/Choice';
import { C, NUM, RADIUS, T, W } from '../_shared/ui';
import { Button, Field, Panel, inputStyle } from '../_shared/kit';
import {
  CATEGORY_TH,
  LANG_TAB,
  STUDIO_LABEL,
  cardErrorText,
  distinctNeeds,
  gameName,
  needLabel,
} from '../AdminCards/cardUi';
import { LANGS, type Draft } from './draft';
import { fieldGrid } from './LangFields';

const ACCEPT = 'image/png,image/jpeg,image/webp';
const PICTURE = 176;
const SPOTS_MAX = 12;
const sizeText = (width: number, height: number) => `${width}\u00a0x\u00a0${height}`;
const ART_SIZE = sizeText(CARD_ART_SIZE, CARD_ART_SIZE);
const small: CSSProperties = { fontSize: T.sm, lineHeight: 1.6, color: C.muted };
const column: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 };
const pickStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 4,
  width: '100%',
  height: PICTURE,
  padding: 0,
  border: 0,
  borderRadius: RADIUS.md,
  boxSizing: 'border-box',
  overflow: 'hidden',
  background: C.fill,
  color: C.label,
  fontSize: T.md,
  lineHeight: 1.6,
  textAlign: 'center',
};
const picture: CSSProperties = { width: '100%', height: '100%', display: 'block' };

interface FilePickProps {
  label: string;
  disabled: boolean;
  onFile: (file: File) => void;
  style?: CSSProperties;
  children: ReactNode;
}

function FilePick({ label, disabled, onFile, style, children }: FilePickProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={() => input.current?.click()}
        style={{ ...pickStyle, cursor: disabled ? 'not-allowed' : 'pointer', ...style }}
      >
        {children}
      </button>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
    </>
  );
}

export interface PicturesProps {
  card: AdminCardTemplate;
  draft: Draft;
  locked: boolean;
  onChange: (change: (draft: Draft) => Draft) => void;
  onToast: (kind: 'ok' | 'err', text: string) => void;
}

export default function Pictures({ card, draft, locked, onChange, onToast }: PicturesProps) {
  const upload = useCardImage();
  const remove = useRemoveCardImage();
  const [size, setSize] = useState<[number, number] | null>(null);
  const off = locked || upload.isPending || remove.isPending;
  const where = (game: GameId) => (card.station && game === card.station.game ? 'เกมของสถานีนี้' : gameName(game));
  const studio = card.games.filter((game) => STUDIO_ASSET_GAMES.includes(game) && STUDIO_LABEL[game]);
  const categories = Object.entries(card.item_categories) as [GameId, readonly string[]][];

  function send(slot: string, file: File, done?: (url: string) => void) {
    if (!ACCEPT.split(',').includes(file.type)) return onToast('err', 'ใช้ไฟล์ JPEG, PNG หรือ WebP');
    upload.mutate(
      { id: card.id, slot, file },
      {
        onSuccess: (r) => (done ? done(r.url) : onToast('ok', 'บันทึกภาพแล้ว')),
        onError: (e) => onToast('err', cardErrorText(e)),
      },
    );
  }

  const wrongSize = size && (size[0] !== CARD_ART_SIZE || size[1] !== CARD_ART_SIZE);

  return (
    <Panel title="ภาพ" note="เลือกไฟล์แล้วบันทึกให้ทันที ไม่มีภาพก็เผยแพร่ได้">
      <div style={fieldGrid(200, 'fill')}>
        <div style={column}>
          <FilePick
            label={card.art_url ? 'เปลี่ยนภาพวาดการ์ด' : 'ใส่ภาพวาดการ์ด'}
            disabled={off}
            onFile={(file) => send('art', file)}
          >
            {card.art_url ? (
              <img
                src={cardArt(card.art_url)}
                alt={`ภาพวาดการ์ด${card.plant.name_th}`}
                width={PICTURE}
                height={PICTURE}
                onLoad={(e) => setSize([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])}
                style={{ ...picture, objectFit: 'contain' }}
              />
            ) : (
              'ใส่ภาพ'
            )}
          </FilePick>
          <div>ภาพวาดการ์ด</div>
          <div style={{ ...small, ...NUM }}>
            {wrongSize ? `ภาพนี้ ${sizeText(size[0], size[1])} ควรเป็น ${ART_SIZE}` : `${ART_SIZE} ไม่มีตัวหนังสือในภาพ`}
          </div>
        </div>
        {distinctNeeds(card.needs).map((need) =>
          need.kind === 'points' ? (
            <SpotPicker
              key={need.key}
              card={card}
              spots={draft.spots}
              disabled={locked}
              onChange={(spots) => onChange((d) => ({ ...d, spots }))}
            />
          ) : (
            <SlotPicture
              key={need.slots[0]}
              need={need}
              card={card}
              where={where(need.game)}
              disabled={off}
              onFile={(file) => send(need.slots[0], file)}
              onRemove={(slot) =>
                remove.mutate(
                  { id: card.id, slot },
                  {
                    onSuccess: () => onToast('ok', 'ลบภาพแล้ว'),
                    onError: (e) => onToast('err', cardErrorText(e)),
                  },
                )
              }
            />
          ),
        )}
      </div>
      {studio.length ? (
        <div style={{ paddingTop: 16, borderTop: `1px solid ${C.rowLine}` }}>
          <div>ภาพที่ทีมกราฟิกทำไว้ในเกมแล้ว</div>
          <div style={small}>
            {studio.map((game) => (
              <div key={game}>
                {gameName(game)}: {STUDIO_LABEL[game]}
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {categories.length ? (
        <ItemsEditor
          items={draft.items}
          categories={categories}
          locked={locked}
          busy={off}
          onChange={(change) => onChange((d) => ({ ...d, items: change(d.items) }))}
          onFile={(file, done) => send('item', file, done)}
        />
      ) : null}
    </Panel>
  );
}

interface SlotPictureProps {
  need: GameAssetNeed;
  card: AdminCardTemplate;
  where: string;
  disabled: boolean;
  onFile: (file: File) => void;
  onRemove: (slot: string) => void;
}

function SlotPicture({ need, card, where, disabled, onFile, onRemove }: SlotPictureProps) {
  const [label, hint] = needLabel(need);
  const slot = need.slots.find((s) => card.game_assets.slots[s]);
  return (
    <div style={column}>
      <FilePick label={`${slot ? 'เปลี่ยน' : 'ใส่'}${label}`} disabled={disabled} onFile={onFile}>
        {slot ? (
          <img
            src={card.game_assets.slots[slot]}
            alt={label}
            width={PICTURE}
            height={PICTURE}
            style={{ ...picture, objectFit: 'contain' }}
          />
        ) : (
          'ใส่ภาพ'
        )}
      </FilePick>
      <div
        style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, minHeight: 48 }}
      >
        <div style={{ minWidth: 0 }}>
          <div>{label}</div>
          <div style={small}>
            {where} {hint}
          </div>
        </div>
        {slot ? (
          <Button
            tone="softDanger"
            size="sm"
            disabled={disabled}
            aria-label={`ลบ${label}`}
            onClick={() => onRemove(slot)}
          >
            ลบ
          </Button>
        ) : null}
      </div>
    </div>
  );
}

interface SpotPickerProps {
  card: AdminCardTemplate;
  spots: Draft['spots'];
  disabled: boolean;
  onChange: (spots: Draft['spots']) => void;
}

function SpotPicker({ card, spots, disabled, onChange }: SpotPickerProps) {
  const src = card.game_assets.slots.spotdiff_edited ?? card.game_assets.slots.spotdiff_original;
  if (!src)
    return (
      <div style={column}>
        <div style={{ ...pickStyle, padding: '0 16px', color: C.mutedOnGrey }}>ใส่ภาพต้นฉบับและภาพที่แก้แล้วก่อน</div>
        <div>จุดที่ต่าง</div>
        <div style={small}>จับผิดภาพ</div>
      </div>
    );
  return (
    <div style={column}>
      <div
        role="button"
        tabIndex={-1}
        aria-label="แตะภาพเพื่อวางจุดที่ต่าง"
        onClick={(e) => {
          if (disabled || spots.length >= SPOTS_MAX) return;
          const box = e.currentTarget.getBoundingClientRect();
          const part = (at: number, size: number) => Math.round((at / size) * 1000) / 1000;
          onChange([...spots, { x: part(e.clientX - box.left, box.width), y: part(e.clientY - box.top, box.height) }]);
        }}
        style={{ position: 'relative', cursor: 'crosshair', borderRadius: RADIUS.md, overflow: 'hidden' }}
      >
        <img src={src} alt="ภาพที่แก้แล้ว" style={{ width: '100%', display: 'block' }} />
        {spots.map((spot, i) => (
          <button
            key={i}
            type="button"
            aria-label={`ลบจุดที่ ${i + 1}`}
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              onChange(spots.filter((_, j) => j !== i));
            }}
            style={{
              position: 'absolute',
              left: `${spot.x * 100}%`,
              top: `${spot.y * 100}%`,
              transform: 'translate(-50%, -50%)',
              width: 44,
              height: 44,
              padding: 0,
              border: 0,
              background: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <span
              style={{
                ...NUM,
                width: 28,
                height: 28,
                borderRadius: RADIUS.pill,
                background: C.danger,
                color: C.white,
                fontSize: T.sm,
                fontWeight: W.strong,
                lineHeight: '28px',
              }}
            >
              {i + 1}
            </span>
          </button>
        ))}
      </div>
      <div style={NUM}>จุดที่ต่าง {spots.length} จุด</div>
      <div style={small}>แตะภาพเพื่อเพิ่ม แตะจุดเพื่อลบ แล้วกดบันทึกการ์ด</div>
    </div>
  );
}

interface ItemsEditorProps {
  items: AdminGameItem[];
  categories: [GameId, readonly string[]][];
  locked: boolean;
  busy: boolean;
  onChange: (change: (items: AdminGameItem[]) => AdminGameItem[]) => void;
  onFile: (file: File, done: (url: string) => void) => void;
}

function ItemsEditor({ items, categories, locked, busy, onChange, onFile }: ItemsEditorProps) {
  const update = (id: string, change: Partial<AdminGameItem>) =>
    onChange((now) => now.map((item) => (item.id === id ? { ...item, ...change } : item)));
  return (
    <div style={{ paddingTop: 16, borderTop: `1px solid ${C.rowLine}` }}>
      <h3 style={{ margin: 0, fontSize: T.md, fontWeight: W.strong, lineHeight: 1.6, color: C.ink }}>
        รายการในเกม{categories.map(([game]) => gameName(game)).join(' และ')}
      </h3>
      <div style={small}>รายการที่ไม่มีภาพจะใช้ภาพวาดการ์ดแทน กดบันทึกการ์ดเมื่อแก้เสร็จ</div>
      {items.map((item, i) => (
        <div
          key={item.id}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            gap: 12,
            padding: '16px 0',
            borderBottom: `1px solid ${C.rowLine}`,
          }}
        >
          <FilePick
            label={`ภาพของ${item.label.th || `รายการ ${i + 1}`}`}
            disabled={busy}
            onFile={(file) => onFile(file, (url) => update(item.id, { image: url }))}
            style={{ flex: 'none', width: 72, height: 72, fontSize: T.sm }}
          >
            {item.image ? (
              <img src={item.image} alt="" width={72} height={72} style={{ ...picture, objectFit: 'cover' }} />
            ) : (
              'ใส่ภาพ'
            )}
          </FilePick>
          <div style={{ ...fieldGrid(180), flex: '1 1 240px', minWidth: 0 }}>
            {LANGS.map((lang) => (
              <Field key={lang} label={`ชื่อ ${LANG_TAB[lang].label}`}>
                <input
                  value={item.label[lang]}
                  lang={LANG_TAB[lang].tag}
                  disabled={locked}
                  onChange={(e) => update(item.id, { label: { ...item.label, [lang]: e.target.value } })}
                  style={inputStyle}
                />
              </Field>
            ))}
            <Field label="หมวด">
              <Choice
                label="หมวด"
                value={item.category}
                disabled={locked}
                onChange={(category) => update(item.id, { category })}
                options={categories.flatMap(([game, list]) =>
                  list.map((key) => ({ value: key, label: CATEGORY_TH[key] ?? key, group: gameName(game) })),
                )}
              />
            </Field>
          </div>
          <Button
            tone="softDanger"
            size="sm"
            disabled={locked}
            aria-label={`ลบรายการ ${item.label.th || i + 1}`}
            onClick={() => onChange((now) => now.filter((it) => it.id !== item.id))}
          >
            ลบ
          </Button>
        </div>
      ))}
      <Button
        disabled={locked || items.length >= GAME_ITEMS_MAX}
        onClick={() =>
          onChange((now) => [
            ...now,
            {
              id: `item-${Date.now().toString(36)}`,
              label: { th: '', en: '', zh: '' },
              image: null,
              category: categories[0][1][0],
            },
          ])
        }
        style={{ marginTop: 16 }}
      >
        เพิ่มรายการ
      </Button>
    </div>
  );
}
