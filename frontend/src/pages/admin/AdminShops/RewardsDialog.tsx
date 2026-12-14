// Reward items bought with GP (docs/08 "ของรางวัลแลกด้วย GP (ราคา สต็อก เปิดแลก)"): list in a dialog, then one
// item's form (names 3 languages, GP price, stock (empty = unlimited), tile icon, picture, open for redeeming).
// Changing them is admin only (game settings): the staff role sees the list read-only.
import { useState, type FormEvent } from 'react';
import { REWARD_KINDS, type AdminRewardRow, type RewardKind } from '@bcq/shared';
import { useAdminRewards, useCreateReward, usePatchReward, useRewardImage } from '@/api/adminShops';
import { ErrorLine } from '../_shared/AdminShell';
import { Dialog, DialogActions } from '../_shared/Dialog';
import Choice from '../_shared/Choice';
import { C, HEAD, btnOutline, btnPrimary, field } from '../_shared/ui';
import { REWARD_KIND_TH, shopErrorText } from './format';
import { Field, SubmitRow } from './ShopDialogs';

export function RewardsDialog({
  open,
  canEdit,
  onClose,
  onSaved,
}: {
  open: boolean;
  canEdit: boolean;
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const list = useAdminRewards(open);
  const [editing, setEditing] = useState<AdminRewardRow | 'new' | null>(null);
  const close = () => {
    setEditing(null);
    onClose();
  };
  const title = editing === 'new' ? 'เพิ่มของรางวัล' : editing ? editing.name_th : 'ของรางวัลแลกด้วย GP';
  const current = editing && editing !== 'new' ? (list.data?.find((w) => w.id === editing.id) ?? editing) : null;

  return (
    <Dialog open={open} onClose={close} title={title} labelledBy="rewards-title">
      {editing ? (
        <RewardForm
          key={editing === 'new' ? 'new' : editing.id}
          reward={current}
          onBack={() => setEditing(null)}
          onSaved={(t) => {
            setEditing(null);
            onSaved(t);
          }}
        />
      ) : (
        <>
          <p style={{ margin: 0, fontSize: 14, color: C.muted, lineHeight: 1.5 }}>
            ผู้เล่นแลกด้วย GP ในหน้าของรางวัล แล้วให้ร้านสแกน QR สต็อกว่าง = ไม่จำกัด
            {canEdit ? '' : ' แก้ไขได้เฉพาะผู้ดูแลระบบ'}
          </p>
          <ErrorLine error={list.error} />
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6, maxHeight: '55dvh', overflowY: 'auto' }}>
            {(list.data ?? []).map((w) => (
              <li
                key={w.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  border: `1px solid ${C.line}`,
                  borderRadius: 10,
                  padding: '8px 10px',
                  background: w.active ? 'transparent' : '#FAF8F3',
                }}
              >
                {w.image ? <img src={w.image} alt="" style={{ width: 36, height: 36, objectFit: 'contain', flexShrink: 0 }} /> : null}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, color: w.active ? C.ink : C.muted }}>{w.name_th}</div>
                  <div style={{ fontSize: 13, color: C.muted }}>
                    {w.cost_gp.toLocaleString('en-US')} GP {w.stock == null ? 'ไม่จำกัด' : `เหลือ ${w.stock.toLocaleString('en-US')}`} แลกแล้ว{' '}
                    {w.redeemed.toLocaleString('en-US')}
                    {w.active ? '' : ' ปิดแลก'}
                  </div>
                </div>
                {canEdit ? (
                  <button type="button" onClick={() => setEditing(w)} aria-label={`แก้ไข ${w.name_th}`} style={{ ...btnOutline, height: 32, fontSize: 13, flexShrink: 0 }}>
                    แก้ไข
                  </button>
                ) : null}
              </li>
            ))}
            {list.isPending ? <li style={{ color: C.muted }}>กำลังโหลด…</li> : null}
          </ul>
          <DialogActions>
            {canEdit ? (
              <button type="button" onClick={() => setEditing('new')} style={{ ...btnOutline, borderStyle: 'dashed' }}>
                + เพิ่มของรางวัล
              </button>
            ) : null}
            <button type="button" onClick={close} style={btnPrimary}>
              ปิด
            </button>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}

function RewardForm({ reward, onBack, onSaved }: { reward: AdminRewardRow | null; onBack: () => void; onSaved: (t: string) => void }) {
  const create = useCreateReward();
  const patch = usePatchReward();
  const image = useRewardImage();
  const [v, setV] = useState({
    name_th: reward?.name_th ?? '',
    name_en: reward?.name_en ?? '',
    name_zh: reward?.name_zh ?? '',
    cost_gp: reward ? String(reward.cost_gp) : '',
    stock: reward?.stock == null ? '' : String(reward.stock),
    kind: (reward?.kind ?? '') as RewardKind | '',
    active: reward?.active ?? true,
  });
  const [error, setError] = useState('');
  const m = reward ? patch : create;
  const set = (k: 'name_th' | 'name_en' | 'name_zh' | 'cost_gp' | 'stock') => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));

  function submit(e: FormEvent) {
    e.preventDefault();
    const cost = Number(v.cost_gp);
    const stock = v.stock.trim() === '' ? null : Number(v.stock);
    if (!v.name_th.trim()) return setError('กรอกชื่อของรางวัล (ไทย)');
    if (!Number.isInteger(cost) || cost < 1) return setError('ราคาเป็น GP ต้องเป็นจำนวนเต็มตั้งแต่ 1');
    if (stock != null && (!Number.isInteger(stock) || stock < 0)) return setError('สต็อกต้องเป็นจำนวนเต็มตั้งแต่ 0 (เว้นว่าง = ไม่จำกัด)');
    setError('');
    const body = {
      name_th: v.name_th.trim(),
      name_en: v.name_en.trim() || null,
      name_zh: v.name_zh.trim() || null,
      cost_gp: cost,
      stock,
      kind: v.kind || null,
      active: v.active,
    };
    if (reward) patch.mutate({ id: reward.id, patch: body }, { onSuccess: (w) => onSaved(`บันทึก ${w.name_th} แล้ว`) });
    else create.mutate(body, { onSuccess: (w) => onSaved(`เพิ่ม ${w.name_th} แล้ว`) });
  }

  return (
    <form onSubmit={submit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <Field title="ชื่อ (ไทย)">
        <input value={v.name_th} onChange={set('name_th')} maxLength={160} style={field} />
      </Field>
      <Field title="ชื่อ (English)">
        <input lang="en" value={v.name_en} onChange={set('name_en')} maxLength={160} style={field} />
      </Field>
      <Field title="ชื่อ (中文)">
        <input lang="zh" value={v.name_zh} onChange={set('name_zh')} maxLength={160} style={field} />
      </Field>
      <div style={{ display: 'flex', gap: 10 }}>
        <div style={{ flex: 1 }}>
          <Field title="ราคา (GP)">
            <input inputMode="numeric" value={v.cost_gp} onChange={set('cost_gp')} style={field} />
          </Field>
        </div>
        <div style={{ flex: 1 }}>
          <Field title="สต็อก" note="ว่าง = ไม่จำกัด">
            <input inputMode="numeric" value={v.stock} onChange={set('stock')} placeholder="ไม่จำกัด" style={field} />
          </Field>
        </div>
      </div>
      <Field title="ไอคอนบนหน้าของรางวัล">
        <Choice<RewardKind | ''>
          label="ไอคอนบนหน้าของรางวัล"
          value={v.kind}
          onChange={(kind) => setV((x) => ({ ...x, kind }))}
          options={[{ value: '', label: 'อัตโนมัติจากชื่อ' }, ...REWARD_KINDS.map((k) => ({ value: k, label: REWARD_KIND_TH[k] }))]}
        />
      </Field>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 15, minHeight: 32 }}>
        <input type="checkbox" checked={v.active} onChange={(e) => setV((x) => ({ ...x, active: e.target.checked }))} style={{ width: 20, height: 20 }} />
        เปิดให้แลก
      </label>
      {reward ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {reward.image ? <img src={reward.image} alt={`ภาพ ${reward.name_th}`} style={{ width: 56, height: 56, objectFit: 'contain', borderRadius: 8, border: `1px solid ${C.line}` }} /> : null}
          <label aria-busy={image.isPending} style={{ ...btnOutline, display: 'inline-flex', alignItems: 'center', boxSizing: 'border-box', cursor: image.isPending ? 'default' : 'pointer', opacity: image.isPending ? 0.6 : 1, fontFamily: HEAD }}>
            {reward.image ? 'เปลี่ยนภาพ' : 'อัปโหลดภาพ'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={image.isPending}
              style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) image.mutate({ id: reward.id, file: f });
              }}
            />
          </label>
          {reward.image ? (
            <button type="button" onClick={() => image.mutate({ id: reward.id, file: null })} style={{ ...btnOutline, borderColor: C.danger, color: C.danger }}>
              ลบภาพ
            </button>
          ) : null}
          <span style={{ fontSize: 13, color: C.muted }}>JPEG / PNG / WebP ไม่เกิน 5 MB ไม่มีภาพ = ใช้ไอคอน</span>
        </div>
      ) : null}
      <ErrorLine error={error || (m.error ? shopErrorText(m.error) : image.error ? shopErrorText(image.error) : null)} />
      <SubmitRow busy={m.isPending} label={reward ? 'บันทึก' : 'เพิ่มของรางวัล'} onCancel={onBack} />
    </form>
  );
}
