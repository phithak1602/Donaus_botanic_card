// Dialogs of AdminShops: new shop, other languages + location of a shop, a shop staff account (new / edit),
// and the password shown once after it was made or reset.
import { useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import type { AdminShopPatch, AdminShopRow, AdminShopStaff, ShopKind, ShopStaffRole } from '@bcq/shared';
import { useCreateShop, useCreateShopStaff, usePatchShopStaff } from '@/api/adminShops';
import { ErrorLine } from '../_shared/AdminShell';
import { Dialog, DialogActions } from '../_shared/Dialog';
import { C, HEAD, btnOutline, btnPrimary, field } from '../_shared/ui';
import { KIND_OPTIONS, ROLE_TH, shopErrorText } from './format';

export const label: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  fontFamily: HEAD,
  fontWeight: 500,
  fontSize: 13.5,
  color: C.label,
};
const hint: CSSProperties = { fontFamily: 'inherit', fontWeight: 400, fontSize: 13, color: C.muted };

export function Field({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <label style={label}>
      {title}
      {children}
      {note ? <span style={hint}>{note}</span> : null}
    </label>
  );
}

export function SubmitRow({ busy, label: text, onCancel }: { busy: boolean; label: string; onCancel: () => void }) {
  return (
    <DialogActions>
      <button type="button" onClick={onCancel} style={btnOutline}>
        ยกเลิก
      </button>
      <button type="submit" disabled={busy} style={{ ...btnPrimary, opacity: busy ? 0.6 : 1 }}>
        {busy ? 'กำลังบันทึก…' : text}
      </button>
    </DialogActions>
  );
}

const CODE_RE = /^[A-Z0-9][A-Z0-9-]{1,19}$/;

export function NewShopDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (s: AdminShopRow) => void }) {
  const create = useCreateShop();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<ShopKind>('drink');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  function close() {
    setName('');
    setCode('');
    setKind('drink');
    setError('');
    create.reset();
    onClose();
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const c = code.trim().toUpperCase();
    if (!name.trim()) return setError('กรอกชื่อร้าน');
    if (c && !CODE_RE.test(c)) return setError('รหัสร้านใช้ได้เฉพาะ A–Z 0–9 และ - (2–20 ตัว)');
    setError('');
    create.mutate(
      { name_th: name.trim(), kind, ...(c ? { code: c } : {}) },
      {
        onSuccess: (s) => {
          setName('');
          setCode('');
          setKind('drink');
          onCreated(s);
        },
      },
    );
  }

  return (
    <Dialog open={open} onClose={close} title="เพิ่มร้าน" labelledBy="new-shop-title">
      <form onSubmit={submit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Field title="ชื่อร้าน">
          <input name="name_th" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} style={field} />
        </Field>
        <Field title="ประเภท">
          <select value={kind} onChange={(e) => setKind(e.target.value as ShopKind)} style={field}>
            {KIND_OPTIONS.map(([k, t]) => (
              <option key={k} value={k}>
                {t}
              </option>
            ))}
          </select>
        </Field>
        <Field title="รหัสร้าน (ใช้ตอนเข้าสู่ระบบ)" note="เว้นว่าง = ระบบตั้งให้เป็น SHOP-เลขร้าน">
          <input
            name="code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="SHOP-06"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={20}
            style={field}
          />
        </Field>
        <ErrorLine error={error || (create.error ? shopErrorText(create.error) : null)} />
        <SubmitRow busy={create.isPending} label="เพิ่มร้าน" onCancel={close} />
      </form>
    </Dialog>
  );
}

export function ShopMoreDialog({ shop, onClose, onSave }: { shop: AdminShopRow; onClose: () => void; onSave: (p: AdminShopPatch) => Promise<void> }) {
  const [v, setV] = useState({
    name_en: shop.name_en ?? '',
    name_zh: shop.name_zh ?? '',
    location_th: shop.location_th ?? '',
    location_en: shop.location_en ?? '',
    location_zh: shop.location_zh ?? '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const patch: AdminShopPatch = {};
    for (const k of Object.keys(v) as (keyof typeof v)[]) {
      const now = v[k].trim();
      if (now !== (shop[k] ?? '')) patch[k] = now === '' ? null : now;
    }
    if (!Object.keys(patch).length) return onClose();
    setBusy(true);
    try {
      await onSave(patch);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={`${shop.name_th} · ภาษาอื่นและที่ตั้ง`} labelledBy="shop-more-title">
      <form onSubmit={submit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Field title="ชื่อร้าน (English)">
          <input lang="en" value={v.name_en} onChange={set('name_en')} maxLength={120} style={field} />
        </Field>
        <Field title="ชื่อร้าน (中文)">
          <input lang="zh" value={v.name_zh} onChange={set('name_zh')} maxLength={120} style={field} />
        </Field>
        <Field title="ที่ตั้ง (ไทย)" note="แสดงในหน้ารายชื่อร้านของผู้เล่น เช่น หน้าโรงเรือน 7 · เว้นว่าง = แสดงประเภทร้านแทน">
          <input value={v.location_th} onChange={set('location_th')} maxLength={160} style={field} />
        </Field>
        <Field title="ที่ตั้ง (English)">
          <input lang="en" value={v.location_en} onChange={set('location_en')} maxLength={160} style={field} />
        </Field>
        <Field title="ที่ตั้ง (中文)">
          <input lang="zh" value={v.location_zh} onChange={set('location_zh')} maxLength={160} style={field} />
        </Field>
        <SubmitRow busy={busy} label="บันทึก" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

export interface PasswordShown {
  title: string;
  name: string;
  username: string;
  code: string;
  password: string;
}

/** New / edit a shop staff account. New: the password is generated unless typed (shown once afterwards). */
export function StaffDialog({
  shop,
  staff,
  onClose,
  onDone,
}: {
  shop: AdminShopRow;
  staff: AdminShopStaff | null;
  onClose: () => void;
  onDone: (toast: string, shown?: PasswordShown) => void;
}) {
  const create = useCreateShopStaff();
  const patch = usePatchShopStaff();
  const [name, setName] = useState(staff?.display_name ?? '');
  const [username, setUsername] = useState(staff?.username ?? '');
  const [role, setRole] = useState<ShopStaffRole>(staff?.role ?? 'staff');
  const [active, setActive] = useState(staff?.active ?? true);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const m = staff ? patch : create;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('กรอกชื่อพนักงาน');
    if (!staff) {
      if (!/^[A-Za-z0-9._-]{3,60}$/.test(username.trim())) return setError('ชื่อผู้ใช้ใช้ได้เฉพาะ a–z 0–9 . _ - (3–60 ตัว)');
      if (password && password.length < 8) return setError('รหัสผ่านต้องยาวอย่างน้อย 8 ตัว');
      setError('');
      create.mutate(
        { shopId: shop.id, body: { display_name: name.trim(), username: username.trim(), role, ...(password ? { password } : {}) } },
        {
          onSuccess: (r) =>
            onDone(`เพิ่มบัญชี ${r.staff.display_name} แล้ว`, {
              title: 'บัญชีพนักงานใหม่',
              name: r.staff.display_name,
              username: r.staff.username,
              code: shop.code,
              password: r.password,
            }),
        },
      );
      return;
    }
    const p: { display_name?: string; role?: ShopStaffRole; active?: boolean } = {};
    if (name.trim() !== staff.display_name) p.display_name = name.trim();
    if (role !== staff.role) p.role = role;
    if (active !== staff.active) p.active = active;
    if (!Object.keys(p).length) return onClose();
    setError('');
    patch.mutate(
      { id: staff.id, patch: p },
      {
        onSuccess: (a) =>
          onDone(p.active === false ? `ปิดบัญชี ${a.display_name} แล้ว (ออกจากระบบทันที)` : p.active ? `เปิดบัญชี ${a.display_name} แล้ว` : `บันทึกบัญชี ${a.display_name} แล้ว`),
      },
    );
  }

  return (
    <Dialog open onClose={onClose} title={staff ? `บัญชี ${staff.display_name}` : `เพิ่มพนักงาน · ${shop.name_th}`} labelledBy="shop-staff-title">
      <form onSubmit={submit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Field title="ชื่อที่แสดง">
          <input name="display_name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} style={field} />
        </Field>
        <Field title="ชื่อผู้ใช้ (ใช้ตอนเข้าสู่ระบบ)" note={staff ? 'เปลี่ยนชื่อผู้ใช้ไม่ได้ ถ้าต้องการให้สร้างบัญชีใหม่' : undefined}>
          <input
            name="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            readOnly={!!staff}
            autoCapitalize="none"
            spellCheck={false}
            maxLength={60}
            style={{ ...field, background: staff ? '#F7F4EC' : '#FFFFFF' }}
          />
        </Field>
        <Field title="ตำแหน่ง">
          <select value={role} onChange={(e) => setRole(e.target.value as ShopStaffRole)} style={field}>
            {(Object.keys(ROLE_TH) as ShopStaffRole[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_TH[r]}
              </option>
            ))}
          </select>
        </Field>
        {staff ? (
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 15, minHeight: 32 }}>
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} style={{ width: 20, height: 20 }} />
            เปิดใช้บัญชี (ปิด = ออกจากระบบทันทีและเข้าใหม่ไม่ได้)
          </label>
        ) : (
          <Field title="รหัสผ่าน" note="เว้นว่าง = ระบบสร้างให้ แสดงครั้งเดียวหลังบันทึก">
            <input type="password" name="new-password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} style={field} />
          </Field>
        )}
        <ErrorLine error={error || (m.error ? shopErrorText(m.error) : null)} />
        <SubmitRow busy={m.isPending} label={staff ? 'บันทึก' : 'เพิ่มบัญชี'} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

/** The password after create / reset: shown once, with what the shop types on ShopLogin. */
export function PasswordDialog({ shown, onClose }: { shown: PasswordShown | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const row = (k: string, v: string, mono = false) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 0', borderBottom: `1px solid ${C.rowLine}` }}>
      <span style={{ color: C.muted }}>{k}</span>
      <strong style={{ fontFamily: mono ? 'ui-monospace, Consolas, monospace' : HEAD, fontSize: mono ? 18 : 15, letterSpacing: mono ? 1 : 0 }}>{v}</strong>
    </div>
  );
  return (
    <Dialog
      open={!!shown}
      onClose={() => {
        setCopied(false);
        onClose();
      }}
      title={shown?.title ?? ''}
      labelledBy="shop-password-title"
    >
      {shown ? (
        <>
          <div style={{ fontSize: 15 }}>
            {row('พนักงาน', shown.name)}
            {row('รหัสร้าน', shown.code)}
            {row('ชื่อผู้ใช้', shown.username)}
            {row('รหัสผ่าน', shown.password, true)}
          </div>
          <p role="note" style={{ margin: 0, fontSize: 14, color: C.danger, lineHeight: 1.5 }}>
            รหัสผ่านแสดงครั้งเดียว จดหรือส่งให้พนักงานร้านตอนนี้ ระบบเก็บไว้แบบเข้ารหัสและดูซ้ำไม่ได้
          </p>
          <DialogActions>
            <button
              type="button"
              style={btnOutline}
              onClick={() => {
                void navigator.clipboard?.writeText(shown.password).then(() => setCopied(true));
              }}
            >
              {copied ? 'คัดลอกแล้ว' : 'คัดลอกรหัสผ่าน'}
            </button>
            <button
              type="button"
              style={btnPrimary}
              onClick={() => {
                setCopied(false);
                onClose();
              }}
            >
              เสร็จแล้ว
            </button>
          </DialogActions>
        </>
      ) : null}
    </Dialog>
  );
}
