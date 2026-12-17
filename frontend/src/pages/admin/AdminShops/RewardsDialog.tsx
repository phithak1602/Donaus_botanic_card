// Reward items bought with GP (docs/08 "ของรางวัลแลกด้วย GP (ราคา สต็อก เปิดแลก)"): list in a dialog, then one
// item's form (names 3 languages, GP price, stock (empty = unlimited), tile icon, picture, open for redeeming).
// Changing them is admin only (game settings): the staff role sees the list read-only.
import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { REWARD_KINDS, type AdminRewardRow, type RewardKind } from '@bcq/shared';
import { ADMIN_REWARDS_KEY, useAdminRewards, useCreateReward, usePatchReward, useRewardImage } from '@/api/adminShops';
import { Dialog, DialogActions } from '../_shared/Dialog';
import Choice from '../_shared/Choice';
import { C, RADIUS, T, W } from '../_shared/ui';
import { Button, EmptyState, Field, LoadError, SkeletonRows, buttonStyle, inputStyle } from '../_shared/kit';
import { REWARD_KIND_TH, count, shopErrorText } from './format';
import { ErrorSlot, SubmitRow, checkBox, checkRow } from './ShopDialogs';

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
  const qc = useQueryClient();
  const patch = usePatchReward();
  const [editing, setEditing] = useState<AdminRewardRow | 'new' | null>(null);
  const [flipped, setFlipped] = useState<Record<number, boolean>>({});
  const [switchError, setSwitchError] = useState<string | null>(null);
  const close = () => {
    setEditing(null);
    setSwitchError(null);
    onClose();
  };

  async function toggle(w: AdminRewardRow) {
    if (!canEdit || w.id in flipped) return;
    const next = !w.active;
    setSwitchError(null);
    setFlipped((x) => ({ ...x, [w.id]: next }));
    try {
      const row = await patch.mutateAsync({ id: w.id, patch: { active: next } });
      qc.setQueryData<AdminRewardRow[]>(ADMIN_REWARDS_KEY, (old) =>
        old?.map((r) => (r.id === row.id ? { ...r, ...row } : r)),
      );
      onSaved(`${next ? 'เปิดแลก' : 'ปิดแลก'} ${w.name_th} แล้ว`);
    } catch (e) {
      setSwitchError(`${w.name_th}: ${shopErrorText(e)}`);
    } finally {
      setFlipped(({ [w.id]: _done, ...rest }) => rest);
    }
  }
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
          <p style={{ margin: 0, fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>
            ผู้เล่นแลกด้วย GP ในหน้าของรางวัล แล้วให้ร้านสแกน QR สต็อกว่าง = ไม่จำกัด
            {canEdit ? '' : ' แก้ไขได้เฉพาะผู้ดูแลระบบ'}
          </p>
          {list.isError ? (
            <LoadError error={list.error} onRetry={() => void list.refetch()} retrying={list.isFetching} />
          ) : null}
          {list.isPending ? (
            <SkeletonRows rows={4} height={36} label="กำลังโหลดของรางวัล" />
          ) : list.data && list.data.length === 0 ? (
            <EmptyState
              title="ยังไม่มีของรางวัล"
              hint={canEdit ? 'กด "+ เพิ่มของรางวัล" เพื่อเพิ่มรายการแรกให้ผู้เล่นแลกด้วย GP' : 'ผู้ดูแลระบบเป็นผู้เพิ่มของรางวัล'}
            />
          ) : (
            <ul
              style={{
                listStyle: 'none',
                margin: 0,
                padding: 0,
                display: 'flex',
                flexDirection: 'column',
                maxHeight: '55dvh',
                overflowY: 'auto',
              }}
            >
              {(list.data ?? []).map((w) => {
                const on = flipped[w.id] ?? w.active;
                return (
                  <li
                    key={w.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 0',
                      borderBottom: `1px solid ${C.rowLine}`,
                    }}
                  >
                    {w.image ? (
                      <img
                        src={w.image}
                        alt=""
                        width={36}
                        height={36}
                        loading="lazy"
                        decoding="async"
                        style={{ width: 36, height: 36, objectFit: 'contain', flexShrink: 0 }}
                      />
                    ) : null}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span
                          style={{ fontWeight: W.strong, fontSize: T.sm, lineHeight: 1.6, color: on ? C.ink : C.muted }}
                        >
                          {w.name_th}
                        </span>
                      </div>
                      <div
                        style={{ fontSize: T.xs, lineHeight: 1.6, color: C.muted, fontVariantNumeric: 'tabular-nums' }}
                      >
                        {count(w.cost_gp)} GP {w.stock == null ? 'ไม่จำกัด' : `เหลือ ${count(w.stock)}`} แลกแล้ว{' '}
                        {count(w.redeemed)}
                      </div>
                    </div>
                    <RewardSwitch
                      on={on}
                      name={w.name_th}
                      disabled={!canEdit || w.id in flipped}
                      onToggle={() => void toggle(w)}
                    />
                    {canEdit ? (
                      <Button
                        size="sm"
                        onClick={() => setEditing(w)}
                        aria-label={`แก้ไข ${w.name_th}`}
                        style={{ flexShrink: 0 }}
                      >
                        แก้ไข
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
          <ErrorSlot error={switchError} />
          <DialogActions>
            {canEdit ? <Button onClick={() => setEditing('new')}>+ เพิ่มของรางวัล</Button> : null}
            <Button variant="primary" onClick={close}>
              ปิด
            </Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}

function RewardSwitch({
  on,
  name,
  disabled,
  onToggle,
}: {
  on: boolean;
  name: string;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={`เปิดให้แลก ${name}`}
        disabled={disabled}
        onClick={onToggle}
        style={{
          position: 'relative',
          display: 'inline-block',
          width: 44,
          height: 24,
          padding: 0,
          border: 0,
          cursor: disabled ? 'not-allowed' : 'pointer',
          borderRadius: RADIUS.pill,
          background: on ? C.green : C.switchOff,
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 3,
            left: 3,
            width: 18,
            height: 18,
            borderRadius: '50%',
            background: C.card,
            transform: on ? 'translateX(20px)' : 'none',
            transition: 'transform 150ms',
          }}
        />
      </button>
      <span
        aria-hidden="true"
        style={{ width: 52, fontSize: T.xs, fontWeight: W.strong, lineHeight: 1.6, color: on ? C.green : C.muted }}
      >
        {on ? 'เปิดแลก' : 'ปิดแลก'}
      </span>
    </div>
  );
}

function RewardForm({
  reward,
  onBack,
  onSaved,
}: {
  reward: AdminRewardRow | null;
  onBack: () => void;
  onSaved: (t: string) => void;
}) {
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
  const set = (k: 'name_th' | 'name_en' | 'name_zh' | 'cost_gp' | 'stock') => (e: { target: { value: string } }) =>
    setV((x) => ({ ...x, [k]: e.target.value }));

  function submit(e: FormEvent) {
    e.preventDefault();
    const cost = Number(v.cost_gp);
    const stock = v.stock.trim() === '' ? null : Number(v.stock);
    if (!v.name_th.trim()) return setError('กรอกชื่อของรางวัล (ไทย)');
    if (!Number.isInteger(cost) || cost < 1) return setError('ราคาเป็น GP ต้องเป็นจำนวนเต็มตั้งแต่ 1');
    if (stock != null && (!Number.isInteger(stock) || stock < 0))
      return setError('สต็อกต้องเป็นจำนวนเต็มตั้งแต่ 0 (เว้นว่าง = ไม่จำกัด)');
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
      <Field label="ชื่อ (ไทย)">
        <input value={v.name_th} onChange={set('name_th')} maxLength={160} style={inputStyle} />
      </Field>
      <Field label="ชื่อ (English)">
        <input lang="en" value={v.name_en} onChange={set('name_en')} maxLength={160} style={inputStyle} />
      </Field>
      <Field label="ชื่อ (中文)">
        <input lang="zh" value={v.name_zh} onChange={set('name_zh')} maxLength={160} style={inputStyle} />
      </Field>
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <Field label="ราคา (GP)" style={{ flex: 1 }}>
          <input
            inputMode="numeric"
            value={v.cost_gp}
            onChange={set('cost_gp')}
            style={{ ...inputStyle, fontVariantNumeric: 'tabular-nums' }}
          />
        </Field>
        <Field label="สต็อก" hint="ว่าง = ไม่จำกัด" style={{ flex: 1 }}>
          <input
            inputMode="numeric"
            value={v.stock}
            onChange={set('stock')}
            placeholder="ไม่จำกัด"
            style={{ ...inputStyle, fontVariantNumeric: 'tabular-nums' }}
          />
        </Field>
      </div>
      <Field label="ไอคอนบนหน้าของรางวัล">
        <Choice<RewardKind | ''>
          label="ไอคอนบนหน้าของรางวัล"
          value={v.kind}
          onChange={(kind) => setV((x) => ({ ...x, kind }))}
          options={[
            { value: '', label: 'อัตโนมัติจากชื่อ' },
            ...REWARD_KINDS.map((k) => ({ value: k, label: REWARD_KIND_TH[k] })),
          ]}
          style={{ fontSize: T.sm }}
        />
      </Field>
      <label style={checkRow}>
        <input
          type="checkbox"
          checked={v.active}
          onChange={(e) => setV((x) => ({ ...x, active: e.target.checked }))}
          style={checkBox}
        />
        เปิดให้แลก
      </label>
      {reward ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {reward.image ? (
            <img
              src={reward.image}
              alt={`ภาพ ${reward.name_th}`}
              width={56}
              height={56}
              style={{ width: 56, height: 56, objectFit: 'contain', borderRadius: RADIUS.sm }}
            />
          ) : null}
          <label
            aria-busy={image.isPending}
            style={{ ...buttonStyle('secondary', 'md', image.isPending), position: 'relative' }}
          >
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
            <Button
              onClick={() => image.mutate({ id: reward.id, file: null })}
              disabled={image.isPending}
              style={{ borderColor: C.danger, color: C.danger }}
            >
              ลบภาพ
            </Button>
          ) : null}
          <span style={{ fontSize: T.xs, color: C.muted, lineHeight: 1.6 }}>
            JPEG / PNG / WebP ไม่เกิน 5 MB ไม่มีภาพ = ใช้ไอคอน
          </span>
        </div>
      ) : null}
      <ErrorSlot
        error={error || (m.error ? shopErrorText(m.error) : image.error ? shopErrorText(image.error) : null)}
      />
      <SubmitRow busy={m.isPending} label={reward ? 'บันทึก' : 'เพิ่มของรางวัล'} onCancel={onBack} />
    </form>
  );
}
