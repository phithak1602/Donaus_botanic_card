// AdminShops (/admin/shops) · design: handoff/design/screens/AdminShops.dc.html (docs/02, docs/08).
// Left: every shop with its kind, active staff accounts, this month's confirmed QRs and discount total (the row
// title adds today's numbers) and its status pill (ร่วมรายการ / พักรายการ: click → confirm → PATCH active).
// A shop name selects it for the panel on the right: name, kind and code (รหัสร้าน for ShopLogin) saved on blur /
// Enter / change, other languages + location in a dialog, the shop staff accounts (reset password → the new one is
// shown once; the name opens the account: name, role label, disable) and "+ เพิ่มพนักงาน".
// Header: reward items bought with GP (dialog; admin only may change them), the month's CSV report, "+ เพิ่มร้าน".
// Who carries the discount (garden or shop) is still open (docs/11): the design's note stays.
import { useEffect, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AdminShopPatch, AdminShopRow, AdminShopsResponse, AdminShopStaff } from '@bcq/shared';
import { ADMIN_SHOPS_KEY, adminShopsCsvUrl, useAdminShops, usePatchShop, useResetShopStaffPassword } from '@/api/adminShops';
import { useReviewBadge } from '@/api/adminFinance';
import { useStaffMe } from '@/api/walk';
import { AdminShell, ErrorLine, useSessionExpired } from '../_shared/AdminShell';
import { ConfirmDialog } from '../_shared/Dialog';
import { Toast, useToast } from '../_shared/Toast';
import { C, HEAD, SANS, btnOutline, btnPrimary, field } from '../_shared/ui';
import { NewShopDialog, PasswordDialog, ShopMoreDialog, StaffDialog, type PasswordShown } from './ShopDialogs';
import { RewardsDialog } from './RewardsDialog';
import { KIND_OPTIONS, KIND_TH, ROLE_TH, baht, monthTh, shopErrorText } from './format';

export default function AdminShops() {
  return (
    <AdminShell active="shops" title="ร้านค้า" reviewCount={useReviewBadge()}>
      <Shops />
    </AdminShell>
  );
}

// line heights reproduce the design's box sizes (its screenshot used the system fallback fonts)
const th: CSSProperties = { fontWeight: 500, padding: '8px 6px', lineHeight: '21px' };
const label: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  fontFamily: HEAD,
  fontWeight: 500,
  fontSize: 13.5,
  lineHeight: '22px',
  color: C.label,
};
const card: CSSProperties = { background: C.card, borderRadius: 16, padding: '18px 20px', boxSizing: 'border-box' };
const h2: CSSProperties = { margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 18, lineHeight: '29px' };
const linkBtn: CSSProperties = {
  border: 0,
  background: 'none',
  padding: 0,
  font: 'inherit',
  color: 'inherit',
  textAlign: 'left',
  cursor: 'pointer',
};

type Ask = { kind: 'active'; shop: AdminShopRow } | { kind: 'reset'; staff: AdminShopStaff; shop: AdminShopRow };

function Shops() {
  const qc = useQueryClient();
  const list = useAdminShops();
  const me = useStaffMe();
  useSessionExpired(list.error);
  const patchM = usePatchShop();
  const [selected, setSelected] = useState<number | null>(null);
  const [busy, setBusy] = useState<Record<number, number>>({});
  const [toast, showToast, clearToast] = useToast();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [dialog, setDialog] = useState<null | 'new' | 'more' | 'rewards' | { staff: AdminShopStaff | null }>(null);
  const [password, setPassword] = useState<PasswordShown | null>(null);

  const data = list.data;
  const shops = data?.shops ?? [];
  const current = shops.find((s) => s.id === selected) ?? shops[0];
  const isAdmin = me.data?.role === 'admin';

  const key = [...ADMIN_SHOPS_KEY, 'this'];
  /** optimistic PATCH of one shop; resolves true when the server accepted it */
  async function patch(id: number, p: AdminShopPatch, ok: string): Promise<boolean> {
    const before = qc.getQueryData<AdminShopsResponse>(key)?.shops.find((s) => s.id === id);
    if (!before) return false;
    const undo = Object.fromEntries(Object.keys(p).map((k) => [k, before[k as keyof AdminShopRow]])) as Partial<AdminShopRow>;
    const merge = (part: Partial<AdminShopRow>) =>
      qc.setQueryData<AdminShopsResponse>(key, (old) => (old ? { ...old, shops: old.shops.map((s) => (s.id === id ? { ...s, ...part } : s)) } : old));
    await qc.cancelQueries({ queryKey: ADMIN_SHOPS_KEY });
    merge(p as Partial<AdminShopRow>);
    setBusy((x) => ({ ...x, [id]: (x[id] ?? 0) + 1 }));
    try {
      const row = await patchM.mutateAsync({ id, patch: p });
      merge(row);
      showToast('ok', ok);
      return true;
    } catch (e) {
      merge(undo);
      showToast('err', `${before.name_th}: ${shopErrorText(e)}`);
      return false;
    } finally {
      setBusy((x) => ({ ...x, [id]: Math.max(0, (x[id] ?? 1) - 1) }));
    }
  }

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <h1 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 26, lineHeight: '42px' }}>ร้านค้า</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={() => setDialog('rewards')} aria-haspopup="dialog" style={btnOutline}>
            ของรางวัลแลก GP
          </button>
          <a
            href={adminShopsCsvUrl(data?.month)}
            download={`shops-${data?.month ?? 'report'}.csv`}
            style={{ ...btnOutline, display: 'inline-flex', alignItems: 'center', boxSizing: 'border-box', textDecoration: 'none' }}
          >
            ส่งออกรายงาน CSV
          </a>
          <button type="button" onClick={() => setDialog('new')} aria-haspopup="dialog" style={btnPrimary}>
            + เพิ่มร้าน
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
        <section aria-labelledby="shops-all" style={{ ...card, flex: '3 1 560px', minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
            <h2 id="shops-all" style={h2}>
              ร้านทั้งหมด
            </h2>
            <span style={{ fontSize: 13.5, lineHeight: '21px', color: C.muted }}>{data ? `ยอดส่วนลดเดือน ${monthTh(data.month)}` : ''}</span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', minWidth: 600, borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: C.muted, fontSize: 13, borderBottom: `1px solid ${C.line}` }}>
                  <th style={th}>ร้าน</th>
                  <th style={th}>ประเภท</th>
                  <th style={th}>พนักงาน</th>
                  <th style={th}>รายการ</th>
                  <th style={th}>ส่วนลดรวม</th>
                  <th style={th}>สถานะ</th>
                </tr>
              </thead>
              <tbody>
                {shops.map((s) => (
                  <ShopRow
                    key={s.id}
                    s={s}
                    selected={s.id === current?.id}
                    busy={!!busy[s.id]}
                    onSelect={() => setSelected(s.id)}
                    onToggle={() => setAsk({ kind: 'active', shop: s })}
                  />
                ))}
                {list.isPending || list.isError || (data && !shops.length) ? (
                  <tr>
                    <td colSpan={6} style={{ padding: '14px 6px', color: C.muted }}>
                      {list.isError ? (
                        <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <ErrorLine error={list.error} />
                          <button type="button" onClick={() => list.refetch()} style={btnOutline}>
                            ลองใหม่
                          </button>
                        </span>
                      ) : list.isPending ? (
                        'กำลังโหลด…'
                      ) : (
                        'ยังไม่มีร้าน กด "+ เพิ่มร้าน"'
                      )}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>

        <aside
          aria-label="ข้อมูลร้าน"
          style={{ ...card, flex: '1 1 320px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          {current ? (
            <ShopPanel
              key={current.id}
              s={current}
              busy={!!busy[current.id]}
              onPatch={(p, ok) => patch(current.id, p, ok)}
              onMore={() => setDialog('more')}
              onStaff={(staff) => setDialog({ staff })}
              onReset={(staff) => setAsk({ kind: 'reset', staff, shop: current })}
            />
          ) : (
            <h2 style={h2}>{list.isPending ? 'กำลังโหลด…' : 'เลือกร้าน'}</h2>
          )}
          <p style={{ margin: 0, fontSize: 13, color: C.muted, lineHeight: 1.5 }}>ภาระส่วนลด (สวนชดเชยหรือร้านรับเอง) รอตกลงกับสวน</p>
        </aside>
      </div>

      <NewShopDialog
        open={dialog === 'new'}
        onClose={() => setDialog(null)}
        onCreated={(s) => {
          setDialog(null);
          setSelected(s.id);
          showToast('ok', `เพิ่ม${s.name_th}แล้ว · รหัสร้าน ${s.code}`);
        }}
      />
      {current && dialog === 'more' ? (
        <ShopMoreDialog
          shop={current}
          onClose={() => setDialog(null)}
          onSave={async (p) => {
            const ok = await patch(current.id, p, `บันทึกข้อมูล${current.name_th}แล้ว`);
            if (ok) setDialog(null);
          }}
        />
      ) : null}
      {current && dialog && typeof dialog === 'object' ? (
        <StaffDialog
          shop={current}
          staff={dialog.staff}
          onClose={() => setDialog(null)}
          onDone={(text, shown) => {
            setDialog(null);
            showToast('ok', text);
            if (shown) setPassword(shown);
          }}
        />
      ) : null}
      <RewardsDialog open={dialog === 'rewards'} canEdit={isAdmin} onClose={() => setDialog(null)} onSaved={(t) => showToast('ok', t)} />

      {ask?.kind === 'active' ? (
        <ConfirmDialog
          open
          title={ask.shop.active ? `พักรายการ${ask.shop.name_th}?` : `ให้${ask.shop.name_th}กลับมาร่วมรายการ?`}
          body={
            ask.shop.active
              ? 'ผู้เล่นจะไม่เห็นร้านนี้ในรายชื่อร้าน และพนักงานของร้านเข้าระบบสแกน QR ไม่ได้จนกว่าจะเปิดอีกครั้ง · ประวัติและยอดเดิมยังอยู่'
              : 'ร้านจะกลับมาแสดงในรายชื่อร้านของผู้เล่น และพนักงานที่บัญชียังเปิดอยู่เข้าระบบได้อีกครั้ง'
          }
          confirmLabel={ask.shop.active ? 'พักรายการ' : 'ร่วมรายการ'}
          danger={ask.shop.active}
          onClose={() => setAsk(null)}
          onConfirm={() => {
            const s = ask.shop;
            setAsk(null);
            void patch(s.id, { active: !s.active }, s.active ? `พักรายการ${s.name_th}แล้ว` : `${s.name_th}กลับมาร่วมรายการแล้ว`);
          }}
        />
      ) : null}
      {ask?.kind === 'reset' ? (
        <ResetConfirm
          staff={ask.staff}
          shop={ask.shop}
          onClose={() => setAsk(null)}
          onDone={(shown) => {
            setAsk(null);
            setPassword(shown);
          }}
        />
      ) : null}
      <PasswordDialog shown={password} onClose={() => setPassword(null)} />
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}

function ShopRow({
  s,
  selected,
  busy,
  onSelect,
  onToggle,
}: {
  s: AdminShopRow;
  selected: boolean;
  busy: boolean;
  onSelect: () => void;
  onToggle: () => void;
}) {
  const staff = s.staff.filter((a) => a.active).length;
  return (
    <tr style={{ borderBottom: `1px solid ${C.rowLine}`, background: s.active ? 'transparent' : '#FAF8F3' }} aria-busy={busy || undefined}>
      <td style={{ padding: '10px 6px', fontWeight: 600, lineHeight: '22px' }}>
        <button type="button" onClick={onSelect} aria-current={selected || undefined} aria-controls="shop-panel" style={{ ...linkBtn, fontWeight: 600 }}>
          {s.name_th}
        </button>
      </td>
      <td>{KIND_TH[s.kind]}</td>
      <td>{staff}</td>
      <td title={`วันนี้ ${s.today.count.toLocaleString('en-US')} รายการ · ${baht(s.today.discount_baht)}`}>{s.month.count.toLocaleString('en-US')}</td>
      <td>{baht(s.month.discount_baht)}</td>
      <td>
        <button
          type="button"
          onClick={onToggle}
          disabled={busy}
          aria-haspopup="dialog"
          aria-label={`${s.name_th} ${s.active ? 'ร่วมรายการ' : 'พักรายการ'} · เปลี่ยนสถานะ`}
          style={{
            border: 0,
            fontFamily: HEAD,
            fontWeight: 600,
            fontSize: 12.5,
            lineHeight: '15px',
            padding: '3px 10px',
            borderRadius: 999,
            color: C.ink,
            background: s.active ? '#E4EFE3' : '#EFEAE0',
            cursor: 'pointer',
          }}
        >
          {s.active ? 'ร่วมรายการ' : 'พักรายการ'}
        </button>
      </td>
    </tr>
  );
}

/** Text field saved on blur / Enter when it changed; Esc puts the saved value back. */
function SavedInput({
  value,
  onSave,
  disabled,
  transform,
  ...rest
}: {
  value: string;
  onSave: (v: string) => Promise<boolean>;
  disabled?: boolean;
  transform?: (v: string) => string;
  name: string;
  'aria-describedby'?: string;
  autoCapitalize?: string;
  spellCheck?: boolean;
}) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  async function commit() {
    const next = transform ? transform(v.trim()) : v.trim();
    if (next === value) {
      setV(value);
      return;
    }
    if (!next) {
      setV(value);
      return;
    }
    const ok = await onSave(next);
    if (!ok) setV(value);
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
    if (e.key === 'Escape') setV(value);
  };
  return <input {...rest} value={v} disabled={disabled} onChange={(e) => setV(e.target.value)} onBlur={() => void commit()} onKeyDown={onKey} style={field} />;
}

function ShopPanel({
  s,
  busy,
  onPatch,
  onMore,
  onStaff,
  onReset,
}: {
  s: AdminShopRow;
  busy: boolean;
  onPatch: (p: AdminShopPatch, ok: string) => Promise<boolean>;
  onMore: () => void;
  onStaff: (a: AdminShopStaff | null) => void;
  onReset: (a: AdminShopStaff) => void;
}) {
  return (
    <div id="shop-panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <h2 style={h2}>{s.name_th}</h2>
        <button
          type="button"
          onClick={onMore}
          aria-haspopup="dialog"
          style={{ ...linkBtn, flexShrink: 0, fontFamily: HEAD, fontSize: 13, color: C.green, minHeight: 24 }}
        >
          ภาษาอื่น · ที่ตั้ง
        </button>
      </div>
      <label style={label}>
        ชื่อร้าน
        <SavedInput name="name_th" value={s.name_th} disabled={busy} onSave={(v) => onPatch({ name_th: v }, `เปลี่ยนชื่อร้านเป็น ${v} แล้ว`)} />
      </label>
      <label style={label}>
        ประเภท
        <select
          aria-label="ประเภทร้าน"
          value={s.kind}
          disabled={busy}
          onChange={(e) => {
            const k = e.target.value as AdminShopRow['kind'];
            void onPatch({ kind: k }, `${s.name_th}: ประเภท ${KIND_TH[k]}`);
          }}
          style={field}
        >
          {KIND_OPTIONS.map(([k, t]) => (
            <option key={k} value={k}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <label style={label}>
        รหัสร้าน (ใช้ตอนเข้าสู่ระบบ)
        <SavedInput
          name="code"
          value={s.code}
          disabled={busy}
          autoCapitalize="characters"
          spellCheck={false}
          transform={(v) => v.toUpperCase().replace(/\s+/g, '-')}
          onSave={(v) => onPatch({ code: v }, `${s.name_th}: รหัสร้าน ${v} · แจ้งพนักงานร้านให้ใช้รหัสใหม่`)}
        />
      </label>
      <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 15, lineHeight: '24px', marginTop: 4 }}>บัญชีพนักงานร้าน</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>
        {s.staff.map((a) => (
          <div
            key={a.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              border: `1px solid ${C.line}`,
              borderRadius: 10,
              padding: '8px 10px',
              background: a.active ? 'transparent' : '#FAF8F3',
            }}
          >
            <button
              type="button"
              onClick={() => onStaff(a)}
              aria-haspopup="dialog"
              title={`ชื่อผู้ใช้ ${a.username}`}
              style={{ ...linkBtn, fontFamily: SANS, fontSize: 14, color: a.active ? C.ink : C.muted, minHeight: 32 }}
            >
              {a.display_name} · {ROLE_TH[a.role]}
              {a.active ? '' : ' · ปิดบัญชี'}
            </button>
            <button
              type="button"
              disabled={!a.active}
              onClick={() => onReset(a)}
              aria-label={`รีเซ็ตรหัสผ่านของ ${a.display_name}`}
              style={{ ...btnOutline, height: 32, fontSize: 13, flexShrink: 0, opacity: a.active ? 1 : 0.45 }}
            >
              รีเซ็ตรหัส
            </button>
          </div>
        ))}
        <button type="button" onClick={() => onStaff(null)} aria-haspopup="dialog" style={{ ...btnOutline, borderStyle: 'dashed' }}>
          + เพิ่มพนักงาน
        </button>
      </div>
    </div>
  );
}

function ResetConfirm({
  staff,
  shop,
  onClose,
  onDone,
}: {
  staff: AdminShopStaff;
  shop: AdminShopRow;
  onClose: () => void;
  onDone: (shown: PasswordShown) => void;
}) {
  const run = useResetShopStaffPassword();
  return (
    <ConfirmDialog
      open
      title={`รีเซ็ตรหัสผ่านของ ${staff.display_name}?`}
      body={`ระบบจะสร้างรหัสผ่านใหม่ให้ แสดงครั้งเดียว รหัสเดิมใช้ไม่ได้ทันที และเครื่องของร้านที่เข้าระบบค้างไว้จะถูกออกจากระบบทันที ต้องเข้าใหม่ด้วยรหัสใหม่ ชื่อผู้ใช้: ${staff.username}`}
      confirmLabel="สร้างรหัสใหม่"
      busy={run.isPending}
      error={<ErrorLine error={run.error ? shopErrorText(run.error) : null} />}
      onClose={onClose}
      onConfirm={() =>
        run.mutate(
          { id: staff.id },
          { onSuccess: (r) => onDone({ title: 'รหัสผ่านใหม่', name: staff.display_name, username: staff.username, code: shop.code, password: r.password }) },
        )
      }
    />
  );
}
