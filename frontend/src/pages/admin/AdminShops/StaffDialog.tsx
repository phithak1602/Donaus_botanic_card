import { useState, type FormEvent } from 'react';
import type { AdminShopRow, AdminShopStaff, AdminShopStaffPatch, ShopStaffRole } from '@bcq/shared';
import { useCreateShopStaff, usePatchShopStaff, useResetShopStaffPassword } from '@/api/adminShops';
import Choice from '../_shared/Choice';
import { Icon } from '../_shared/icons';
import { Button, Dialog, DialogActions, Field, Pill, inputStyle } from '../_shared/kit';
import Switch from '../_shared/Switch';
import { C, SANS, T, W } from '../_shared/ui';
import { ROLE_TH, shopErrorText } from './format';
import type { TabProps } from './RewardsTab';
import { Caption, ErrorSlot, FormFoot } from './parts';

type View =
  | { kind: 'list' }
  | { kind: 'form'; staff: AdminShopStaff | null }
  | { kind: 'reset'; staff: AdminShopStaff }
  | { kind: 'password'; staff: AdminShopStaff; password: string };

export interface StaffDialogProps extends TabProps {
  shop: AdminShopRow;
  onClose: () => void;
}

export default function StaffDialog({ shop, onClose, toast }: StaffDialogProps) {
  const [view, setView] = useState<View>({ kind: 'list' });
  const [busy, setBusy] = useState(false);
  const back = () => setView({ kind: 'list' });
  const title = {
    list: 'พนักงานร้าน',
    form: view.kind === 'form' && view.staff ? 'แก้ไขบัญชีพนักงาน' : 'เพิ่มพนักงาน',
    reset: 'สร้างรหัสผ่านใหม่?',
    password: 'รหัสผ่านของพนักงาน',
  }[view.kind];

  return (
    <Dialog open onClose={onClose} busy={busy} title={title} sub={shop.name_th} labelledBy="shop-staff-title">
      {view.kind === 'list' ? (
        <StaffList
          staff={shop.staff}
          onAdd={() => setView({ kind: 'form', staff: null })}
          onEdit={(staff) => setView({ kind: 'form', staff })}
          onReset={(staff) => setView({ kind: 'reset', staff })}
        />
      ) : view.kind === 'form' ? (
        <StaffForm
          shop={shop}
          staff={view.staff}
          onBusy={setBusy}
          onBack={back}
          onSaved={(message) => {
            back();
            toast('ok', message);
          }}
          onCreated={(staff, password) => setView({ kind: 'password', staff, password })}
        />
      ) : view.kind === 'reset' ? (
        <ResetView
          staff={view.staff}
          onBusy={setBusy}
          onBack={back}
          onDone={(password) => setView({ kind: 'password', staff: view.staff, password })}
        />
      ) : (
        <PasswordView code={shop.code} staff={view.staff} password={view.password} onBack={back} />
      )}
    </Dialog>
  );
}

const line = `1px solid ${C.line}`;

interface StaffListProps {
  staff: AdminShopStaff[];
  onAdd: () => void;
  onEdit: (account: AdminShopStaff) => void;
  onReset: (account: AdminShopStaff) => void;
}

function StaffList({ staff, onAdd, onEdit, onReset }: StaffListProps) {
  return (
    <div>
      {staff.length ? (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: line }}>
          {staff.map((a) => (
            <li
              key={a.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '14px 0',
                borderBottom: line,
              }}
            >
              <button
                type="button"
                aria-label={`แก้ไขบัญชีของ ${a.display_name}`}
                onClick={() => onEdit(a)}
                style={{
                  minWidth: 0,
                  minHeight: 48,
                  padding: 0,
                  border: 0,
                  background: 'none',
                  fontFamily: SANS,
                  fontSize: T.md,
                  lineHeight: 1.6,
                  color: C.ink,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ minWidth: 0, overflowWrap: 'break-word' }}>{a.display_name}</span>
                  <Icon name="pencil" size={16} />
                </span>
                <span style={{ display: 'block', fontSize: T.sm, color: C.muted }}>
                  {ROLE_TH[a.role]} ชื่อผู้ใช้ {a.username}
                </span>
              </button>
              {a.active ? (
                <Button
                  tone="soft"
                  aria-label={`รีเซ็ตรหัสของ ${a.display_name}`}
                  onClick={() => onReset(a)}
                  style={{ flex: 'none' }}
                >
                  รีเซ็ตรหัส
                </Button>
              ) : (
                <Pill tone="neutral">ปิดบัญชีแล้ว</Pill>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p style={{ margin: 0, padding: '14px 0', borderTop: line, borderBottom: line, color: C.label }}>
          ร้านนี้ยังไม่มีพนักงาน จึงยังสแกน QR ไม่ได้
        </p>
      )}
      <div style={{ margin: '16px 0' }}>
        <Caption>พนักงานร้านใช้บัญชีนี้เข้าหน้าสแกน QR ของร้าน</Caption>
      </div>
      <Button variant="primary" onClick={onAdd} style={{ width: '100%' }}>
        เพิ่มพนักงาน
      </Button>
    </div>
  );
}

interface StaffFormProps {
  shop: AdminShopRow;
  staff: AdminShopStaff | null;
  onBusy: (busy: boolean) => void;
  onBack: () => void;
  onSaved: (message: string) => void;
  onCreated: (staff: AdminShopStaff, password: string) => void;
}

function StaffForm({ shop, staff, onBusy, onBack, onSaved, onCreated }: StaffFormProps) {
  const create = useCreateShopStaff();
  const patch = usePatchShopStaff();
  const [name, setName] = useState(staff?.display_name ?? '');
  const [username, setUsername] = useState(staff?.username ?? '');
  const [role, setRole] = useState<ShopStaffRole>(staff?.role ?? 'staff');
  const [active, setActive] = useState(staff?.active ?? true);
  const [asked, setAsked] = useState(false);
  const m = staff ? patch : create;
  const wrongName = name.trim() ? null : 'กรอกชื่อพนักงาน';
  const wrongUser =
    staff || /^[A-Za-z0-9._-]{3,60}$/.test(username.trim()) ? null : 'ใช้ได้เฉพาะ a ถึง z ตัวเลข จุด _ และ - อย่างน้อย 3 ตัว';

  function save(e: FormEvent) {
    e.preventDefault();
    setAsked(true);
    if (wrongName || wrongUser || m.isPending) return;
    const display_name = name.trim();
    const onSettled = () => onBusy(false);
    if (!staff) {
      onBusy(true);
      create.mutate(
        { shopId: shop.id, body: { display_name, username: username.trim(), role } },
        { onSettled, onSuccess: (r) => onCreated(r.staff, r.password) },
      );
      return;
    }
    const changed: AdminShopStaffPatch = {
      ...(display_name !== staff.display_name ? { display_name } : {}),
      ...(role !== staff.role ? { role } : {}),
      ...(active !== staff.active ? { active } : {}),
    };
    if (!Object.keys(changed).length) return onBack();
    onBusy(true);
    patch.mutate(
      { id: staff.id, patch: changed },
      {
        onSettled,
        onSuccess: (a) =>
          onSaved(changed.active === false ? `ปิดบัญชี ${a.display_name} แล้ว` : `บันทึกบัญชี ${a.display_name} แล้ว`),
      },
    );
  }

  return (
    <form onSubmit={save} noValidate>
      <Field label="ชื่อที่แสดง" reserveError error={asked ? wrongName : null}>
        <input
          aria-label="ชื่อที่แสดง"
          value={name}
          maxLength={100}
          disabled={m.isPending}
          aria-invalid={(asked && !!wrongName) || undefined}
          onChange={(e) => setName(e.target.value)}
          style={inputStyle}
        />
      </Field>
      <Field label="ชื่อผู้ใช้" reserveError error={asked ? wrongUser : null}>
        <input
          aria-label="ชื่อผู้ใช้"
          value={username}
          maxLength={60}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          readOnly={!!staff}
          disabled={m.isPending}
          aria-invalid={(asked && !!wrongUser) || undefined}
          onChange={(e) => setUsername(e.target.value)}
          style={{ ...inputStyle, ...(staff ? { background: C.fill, color: C.label } : null) }}
        />
      </Field>
      <Field label="ตำแหน่ง">
        <Choice<ShopStaffRole>
          label="ตำแหน่ง"
          value={role}
          disabled={m.isPending}
          onChange={setRole}
          options={[
            { value: 'lead', label: ROLE_TH.lead },
            { value: 'staff', label: ROLE_TH.staff },
          ]}
        />
      </Field>
      {staff ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginTop: 20 }}>
          <div>
            <div style={{ color: C.ink }}>เปิดใช้บัญชี</div>
            <Caption>ปิดแล้วพนักงานคนนี้ออกจากระบบทันที และเข้าใหม่ไม่ได้</Caption>
          </div>
          <Switch label="เปิดใช้บัญชี" checked={active} disabled={m.isPending} onChange={setActive} />
        </div>
      ) : (
        <div style={{ marginTop: 12 }}>
          <Caption>ระบบสร้างรหัสผ่านให้ และแสดงครั้งเดียวหลังเพิ่มบัญชี</Caption>
        </div>
      )}
      <FormFoot
        error={m.error ? shopErrorText(m.error) : null}
        submit={staff ? 'บันทึกบัญชี' : 'เพิ่มบัญชี'}
        cancel="ย้อนกลับ"
        busy={m.isPending}
        onCancel={onBack}
      />
    </form>
  );
}

interface ResetViewProps {
  staff: AdminShopStaff;
  onBusy: (busy: boolean) => void;
  onBack: () => void;
  onDone: (password: string) => void;
}

function ResetView({ staff, onBusy, onBack, onDone }: ResetViewProps) {
  const reset = useResetShopStaffPassword();
  return (
    <div>
      <p style={{ margin: 0, color: C.label, lineHeight: 1.6 }}>
        รหัสผ่านใหม่ของ {staff.display_name} จะแสดงครั้งเดียว รหัสเดิมใช้ไม่ได้ทันที และเครื่องที่เข้าระบบค้างไว้ต้องเข้าใหม่
      </p>
      <ErrorSlot error={reset.error ? shopErrorText(reset.error) : null} />
      <DialogActions>
        <Button onClick={onBack} disabled={reset.isPending}>
          ย้อนกลับ
        </Button>
        <Button
          variant="primary"
          busy={reset.isPending}
          onClick={() => {
            onBusy(true);
            reset.mutate({ id: staff.id }, { onSuccess: (r) => onDone(r.password), onSettled: () => onBusy(false) });
          }}
        >
          สร้างรหัสใหม่
        </Button>
      </DialogActions>
    </div>
  );
}

interface PasswordViewProps {
  code: string;
  staff: AdminShopStaff;
  password: string;
  onBack: () => void;
}

function PasswordView({ code, staff, password, onBack }: PasswordViewProps) {
  const [copied, setCopied] = useState(false);
  const rows: [string, string][] = [
    ['พนักงาน', staff.display_name],
    ['รหัสร้าน', code],
    ['ชื่อผู้ใช้', staff.username],
    ['รหัสผ่าน', password],
  ];
  return (
    <div>
      <dl style={{ margin: 0, borderTop: line }}>
        {rows.map(([label, value]) => (
          <div
            key={label}
            style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '10px 0', borderBottom: line }}
          >
            <dt style={{ color: C.muted }}>{label}</dt>
            <dd
              style={{
                margin: 0,
                minWidth: 0,
                overflowWrap: 'anywhere',
                fontWeight: W.strong,
                color: C.ink,
                fontFamily: value === password ? 'ui-monospace, Consolas, monospace' : undefined,
              }}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <p style={{ margin: '12px 0 0', color: C.label, lineHeight: 1.6 }}>
        รหัสผ่านแสดงครั้งเดียว จดหรือส่งให้พนักงานร้านตอนนี้ ถ้าลืมให้รีเซ็ตรหัสใหม่
      </p>
      <div
        aria-live="polite"
        style={{ minHeight: 23, fontSize: T.sm, fontWeight: W.strong, color: C.green, lineHeight: 1.6 }}
      >
        {copied ? 'คัดลอกแล้ว' : ''}
      </div>
      <DialogActions>
        <Button onClick={() => void navigator.clipboard?.writeText(password).then(() => setCopied(true))}>
          คัดลอกรหัสผ่าน
        </Button>
        <Button variant="primary" onClick={onBack}>
          จดรหัสแล้ว
        </Button>
      </DialogActions>
    </div>
  );
}
