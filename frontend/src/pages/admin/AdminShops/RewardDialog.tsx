import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AdminRewardPatch, AdminRewardRow, RewardKind } from '@bcq/shared';
import { REWARD_KINDS } from '@bcq/shared';
import { useCreateReward, usePatchReward, useRemoveRewardImage, useUploadReward } from '@/api/adminShops';
import Choice from '../_shared/Choice';
import { Button, Dialog, Field, inputStyle, labelTextStyle } from '../_shared/kit';
import { C, RADIUS, T } from '../_shared/ui';
import { REWARD_KIND_TH, shopErrorText, whole } from './format';
import { Caption, FormFoot, LangSwitch, pair, type Lang } from './parts';
import { pictureProblem, readPicture, type Picked } from './picture';

export interface RewardDialogProps {
  reward: AdminRewardRow | null;
  onClose: () => void;
  onDone: (message: string) => void;
}

const FIELDS = ['name_th', 'name_en', 'name_zh', 'kind', 'cost_gp', 'stock'] as const;
type Values = Pick<AdminRewardRow, (typeof FIELDS)[number]>;

function changes(row: AdminRewardRow, next: Values): AdminRewardPatch {
  return Object.fromEntries(FIELDS.filter((k) => row[k] !== next[k]).map((k) => [k, next[k]]));
}

export default function RewardDialog({ reward, onClose, onDone }: RewardDialogProps) {
  const create = useCreateReward();
  const upload = useUploadReward();
  const removeImage = useRemoveRewardImage();
  const patch = usePatchReward();
  const [lang, setLang] = useState<Lang>('th');
  const [names, setNames] = useState<Record<Lang, string>>({
    th: reward?.name_th ?? '',
    en: reward?.name_en ?? '',
    zh: reward?.name_zh ?? '',
  });
  const [kind, setKind] = useState<RewardKind>(reward?.kind ?? 'gift');
  const [cost, setCost] = useState(reward ? String(reward.cost_gp) : '');
  const [stock, setStock] = useState(reward?.stock == null ? '' : String(reward.stock));
  const [picked, setPicked] = useState<Picked | null>(null);
  const [cleared, setCleared] = useState(false);
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const saved = useRef(reward);
  const sent = useRef<File | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      if (picked) URL.revokeObjectURL(picked.url);
    },
    [picked],
  );

  const tall = kind === 'wallpaper';
  const wrong = picked ? pictureProblem(picked, tall) : null;
  const missing = tall && !picked && !reward?.has_file && reward?.kind !== 'wallpaper';
  const costGp = whole(cost);
  const left = stock.trim() === '' ? null : whole(stock);
  const errors = {
    name: names.th.trim() ? null : 'กรอกชื่อของรางวัล',
    cost: costGp !== null && costGp >= 1 && costGp <= 1_000_000 ? null : 'ใส่จำนวนเต็มตั้งแต่ 1',
    stock: stock.trim() === '' || (left !== null && left <= 1_000_000) ? null : 'ใส่จำนวนเต็มตั้งแต่ 0',
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    setAsked(true);
    setFailed(null);
    if (errors.name) setLang('th');
    if (errors.name || errors.cost || errors.stock || costGp === null || wrong || missing || busy) return;
    const next: Values = {
      name_th: names.th.trim(),
      name_en: names.en.trim() || null,
      name_zh: names.zh.trim() || null,
      kind: reward && reward.kind === null && kind === 'gift' ? null : kind,
      cost_gp: costGp,
      stock: left,
    };
    setBusy(true);
    try {
      let row = saved.current ?? (await create.mutateAsync({ ...next, ...(tall ? { active: false } : {}) }));
      saved.current = row;
      if (picked && sent.current !== picked.file) {
        row = await upload.mutateAsync({ id: row.id, field: tall ? 'file' : 'image', file: picked.file });
        saved.current = row;
        sent.current = picked.file;
      }
      if (cleared && !tall && row.image) {
        row = await removeImage.mutateAsync(row.id);
        saved.current = row;
      }
      const rest = { ...changes(row, next), ...(!reward && tall ? { active: true } : {}) };
      if (Object.keys(rest).length) await patch.mutateAsync({ id: row.id, patch: rest });
      onDone(`${reward ? 'บันทึก' : 'เพิ่ม'} ${next.name_th} แล้ว`);
    } catch (err) {
      setFailed(shopErrorText(err));
      setBusy(false);
    }
  }

  const removing = cleared && !tall;
  const picture = picked && !wrong ? picked.url : removing ? null : reward?.image;
  const note = wrong
    ? { text: wrong, color: C.danger }
    : picked
      ? { text: 'เลือกแล้ว กดบันทึกเพื่อใช้รูปนี้', color: C.green }
      : asked && missing
        ? { text: 'เลือกไฟล์ที่ผู้เล่นจะได้ก่อน', color: C.danger }
        : removing && reward?.image
          ? { text: 'กดบันทึกเพื่อลบรูปนี้', color: C.danger }
          : { text: tall ? 'PNG หรือ JPG แนวตั้ง ไม่เกิน 5 MB' : 'PNG หรือ JPG ไม่เกิน 5 MB', color: C.muted };

  return (
    <Dialog
      open
      onClose={onClose}
      busy={busy}
      width={680}
      title={reward ? 'แก้ไขของรางวัล' : 'เพิ่มของรางวัล'}
      labelledBy="reward-dialog-title"
    >
      <form onSubmit={(e) => void save(e)} noValidate>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px 32px', alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 300px', minWidth: 0 }}>
            <LangSwitch value={lang} onChange={setLang} />
            <Field label="ชื่อของรางวัล" reserveError error={asked && lang === 'th' ? errors.name : null}>
              <input
                aria-label="ชื่อของรางวัล"
                lang={lang}
                value={names[lang]}
                maxLength={160}
                disabled={busy}
                aria-invalid={(asked && lang === 'th' && !!errors.name) || undefined}
                onChange={(e) => setNames({ ...names, [lang]: e.target.value })}
                style={inputStyle}
              />
            </Field>
            <Field label="ประเภท" reserveError>
              <Choice<RewardKind>
                label="ประเภท"
                value={kind}
                disabled={busy}
                onChange={setKind}
                options={REWARD_KINDS.filter((k) => k !== 'tree').map((k) => ({ value: k, label: REWARD_KIND_TH[k] }))}
              />
            </Field>
            <div style={pair}>
              <Field label="ใช้กี่ GP" reserveError error={asked ? errors.cost : null}>
                <input
                  aria-label="ใช้กี่ GP"
                  value={cost}
                  inputMode="numeric"
                  maxLength={9}
                  disabled={busy}
                  aria-invalid={(asked && !!errors.cost) || undefined}
                  onChange={(e) => setCost(e.target.value)}
                  style={{ ...inputStyle, textAlign: 'right' }}
                />
              </Field>
              <Field label="จำนวนคงเหลือ" reserveError error={asked ? errors.stock : null}>
                <input
                  aria-label="จำนวนคงเหลือ"
                  value={stock}
                  inputMode="numeric"
                  maxLength={9}
                  disabled={busy}
                  aria-invalid={(asked && !!errors.stock) || undefined}
                  onChange={(e) => setStock(e.target.value)}
                  style={{ ...inputStyle, textAlign: 'right' }}
                />
              </Field>
            </div>
            <Caption>เว้นจำนวนคงเหลือว่างไว้เมื่อไม่จำกัด</Caption>
            <div
              style={{
                borderTop: `1px solid ${C.line}`,
                marginTop: 12,
                paddingTop: 12,
                minHeight: 52,
                color: C.label,
                lineHeight: 1.6,
              }}
            >
              {tall ? 'ผู้เล่นโหลดไฟล์นี้ได้ทันทีหลังแลก ไม่ต้องไปที่ร้าน' : 'ผู้เล่นได้ QR หลังแลก แล้วนำไปให้ร้านสแกน'}
            </div>
          </div>
          <div style={{ flex: '0 0 200px', minHeight: 436 }}>
            <div style={{ ...labelTextStyle, marginBottom: 6 }}>{tall ? 'ไฟล์ที่ผู้เล่นได้' : 'รูปของรางวัล'}</div>
            <div
              style={{
                width: 200,
                height: tall ? 300 : 200,
                borderRadius: RADIUS.md,
                overflow: 'hidden',
                background: C.fill,
                color: C.muted,
                fontSize: T.sm,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {picture ? (
                <img
                  src={picture}
                  width={200}
                  height={tall ? 300 : 200}
                  alt={picked && !wrong ? 'รูปที่เลือกใหม่' : 'รูปที่ใช้อยู่'}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              ) : (
                'ยังไม่มีรูป'
              )}
            </div>
            <Button
              tone="soft"
              disabled={busy}
              onClick={() => input.current?.click()}
              style={{ width: '100%', marginTop: 12 }}
            >
              {tall ? (reward?.has_file ? 'เปลี่ยนไฟล์' : 'อัปโหลดไฟล์') : picture ? 'เปลี่ยนรูป' : 'อัปโหลดรูป'}
            </Button>
            {tall ? null : (
              <Button
                tone="softDanger"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setPicked(null);
                  setCleared(true);
                }}
                style={{ width: '100%', marginTop: 8, visibility: picture || picked ? 'visible' : 'hidden' }}
              >
                ลบรูป
              </Button>
            )}
            <input
              ref={input}
              type="file"
              hidden
              tabIndex={-1}
              accept="image/png,image/jpeg"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                void readPicture(file).then((chosen) => {
                  setPicked(chosen);
                  setCleared(false);
                });
              }}
            />
            <div
              role="status"
              style={{ minHeight: 46, marginTop: 8, fontSize: T.sm, lineHeight: 1.6, color: note.color }}
            >
              {note.text}
            </div>
          </div>
        </div>
        <FormFoot error={failed} submit="บันทึกของรางวัล" busy={busy} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
