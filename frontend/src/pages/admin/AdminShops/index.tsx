// AdminShops (/admin/shops) design: handoff/design/screens/AdminShops.dc.html (docs/02, docs/08).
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
import {
  ADMIN_SHOPS_KEY,
  adminShopsCsvUrl,
  useAdminShops,
  usePatchShop,
  useResetShopStaffPassword,
} from '@/api/adminShops';
import { useReviewBadge } from '@/api/adminFinance';
import { useStaffMe } from '@/api/walk';
import { AdminShell, useSessionExpired } from '../_shared/AdminShell';
import { ConfirmDialog } from '../_shared/Dialog';
import { Toast, useToast } from '../_shared/Toast';
import Choice from '../_shared/Choice';
import { C, RADIUS, SANS, T, W } from '../_shared/ui';
import {
  Button,
  Card,
  EmptyState,
  Field,
  LoadError,
  PageHeader,
  Pill,
  Skeleton,
  SkeletonRows,
  TableWrap,
  Th,
  buttonStyle,
  cardStyle,
  h2Style,
  inputStyle,
  tdStyle,
  cellKey,
} from '../_shared/kit';
import {
  ErrorSlot,
  NewShopDialog,
  PasswordDialog,
  ShopMoreDialog,
  StaffDialog,
  type PasswordShown,
} from './ShopDialogs';
import { RewardsDialog } from './RewardsDialog';
import { KIND_OPTIONS, KIND_TH, ROLE_TH, baht, count, monthTh, shopErrorText } from './format';

export default function AdminShops() {
  return (
    <AdminShell active="shops" title="ร้านค้า" reviewCount={useReviewBadge()}>
      <Shops />
    </AdminShell>
  );
}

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
    const undo = Object.fromEntries(
      Object.keys(p).map((k) => [k, before[k as keyof AdminShopRow]]),
    ) as Partial<AdminShopRow>;
    const merge = (part: Partial<AdminShopRow>) =>
      qc.setQueryData<AdminShopsResponse>(key, (old) =>
        old ? { ...old, shops: old.shops.map((s) => (s.id === id ? { ...s, ...part } : s)) } : old,
      );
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
      <PageHeader
        title="ร้านค้า"
        actions={
          <>
            <Button onClick={() => setDialog('rewards')} aria-haspopup="dialog">
              ของรางวัลแลก GP
            </Button>
            <a
              href={adminShopsCsvUrl(data?.month)}
              download={`shops-${data?.month ?? 'report'}.csv`}
              style={buttonStyle('secondary')}
            >
              ส่งออกรายงาน CSV
            </a>
            <Button variant="primary" onClick={() => setDialog('new')} aria-haspopup="dialog">
              + เพิ่มร้าน
            </Button>
          </>
        }
      />

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
        <Card
          title="ร้านทั้งหมด"
          actions={
            <span style={{ fontSize: T.sm, lineHeight: 1.6, color: C.muted, minHeight: 22 }}>
              {data ? `ยอดส่วนลดเดือน ${monthTh(data.month)}` : ''}
            </span>
          }
          style={{ flex: '3 1 560px' }}
        >
          {list.isError ? (
            <LoadError error={list.error} onRetry={() => void list.refetch()} retrying={list.isFetching} />
          ) : null}
          {data ? (
            shops.length ? (
              <TableWrap label="ร้านทั้งหมด" minWidth={600}>
                <thead>
                  <tr>
                    <Th>ร้าน</Th>
                    <Th>ประเภท</Th>
                    <Th align="right">พนักงาน</Th>
                    <Th align="right">รายการ</Th>
                    <Th align="right">ส่วนลดรวม</Th>
                    <Th>สถานะ</Th>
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
                </tbody>
              </TableWrap>
            ) : (
              <EmptyState title="ยังไม่มีร้าน" hint='กด "+ เพิ่มร้าน" ด้านบนเพื่อเพิ่มร้านแรก แล้วเพิ่มบัญชีพนักงานร้านให้สแกนส่วนลดได้' />
            )
          ) : list.isPending ? (
            <SkeletonRows rows={6} height={24} label="กำลังโหลดรายชื่อร้าน" />
          ) : null}
        </Card>

        <aside
          aria-label="ข้อมูลร้าน"
          style={{ ...cardStyle, flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 14 }}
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
          ) : list.isPending ? (
            <PanelSkeleton />
          ) : (
            <h2 style={h2Style}>เลือกร้าน</h2>
          )}
          <p style={{ margin: 0, fontSize: T.xs, color: C.muted, lineHeight: 1.6 }}>
            ภาระส่วนลด (สวนชดเชยหรือร้านรับเอง) รอตกลงกับสวน
          </p>
        </aside>
      </div>

      <NewShopDialog
        open={dialog === 'new'}
        onClose={() => setDialog(null)}
        onCreated={(s) => {
          setDialog(null);
          setSelected(s.id);
          showToast('ok', `เพิ่ม${s.name_th}แล้ว รหัสร้าน ${s.code}`);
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
      <RewardsDialog
        open={dialog === 'rewards'}
        canEdit={isAdmin}
        onClose={() => setDialog(null)}
        onSaved={(t) => showToast('ok', t)}
      />

      {ask?.kind === 'active' ? (
        <ConfirmDialog
          open
          title={ask.shop.active ? `พักรายการ${ask.shop.name_th}?` : `ให้${ask.shop.name_th}กลับมาร่วมรายการ?`}
          body={
            ask.shop.active
              ? 'ผู้เล่นจะไม่เห็นร้านนี้ในรายชื่อร้าน และพนักงานของร้านเข้าระบบสแกน QR ไม่ได้จนกว่าจะเปิดอีกครั้ง ประวัติและยอดเดิมยังอยู่'
              : 'ร้านจะกลับมาแสดงในรายชื่อร้านของผู้เล่น และพนักงานที่บัญชียังเปิดอยู่เข้าระบบได้อีกครั้ง'
          }
          confirmLabel={ask.shop.active ? 'พักรายการ' : 'ร่วมรายการ'}
          danger={ask.shop.active}
          onClose={() => setAsk(null)}
          onConfirm={() => {
            const s = ask.shop;
            setAsk(null);
            void patch(
              s.id,
              { active: !s.active },
              s.active ? `พักรายการ${s.name_th}แล้ว` : `${s.name_th}กลับมาร่วมรายการแล้ว`,
            );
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
    <tr
      style={{ background: s.active ? 'transparent' : C.subtle, color: s.active ? undefined : C.muted }}
      aria-busy={busy || undefined}
    >
      <td style={tdStyle()}>
        <button
          type="button"
          onClick={onSelect}
          aria-current={selected || undefined}
          aria-controls="shop-panel"
          style={{
            ...linkBtn,
            fontWeight: W.strong,
            color: selected ? C.green : s.active ? C.ink : C.muted,
            minHeight: 32,
          }}
        >
          {s.name_th}
        </button>
      </td>
      <td style={{ ...tdStyle(), whiteSpace: 'nowrap' }}>{KIND_TH[s.kind]}</td>
      <td style={tdStyle('right')}>{count(staff)}</td>
      <td style={tdStyle('right')} title={`วันนี้ ${count(s.today.count)} รายการ ${baht(s.today.discount_baht)}`}>
        {count(s.month.count)}
      </td>
      <td style={{ ...cellKey('right'), whiteSpace: 'nowrap' }}>{baht(s.month.discount_baht)}</td>
      <td style={tdStyle()}>
        <button
          type="button"
          onClick={onToggle}
          disabled={busy}
          aria-haspopup="dialog"
          aria-label={`${s.name_th} ${s.active ? 'ร่วมรายการ' : 'พักรายการ'} เปลี่ยนสถานะ`}
          style={{
            ...linkBtn,
            display: 'inline-flex',
            cursor: busy ? 'not-allowed' : 'pointer',
            opacity: busy ? 0.5 : 1,
          }}
        >
          <Pill tone={s.active ? 'ok' : 'neutral'}>{s.active ? 'ร่วมรายการ' : 'พักรายการ'}</Pill>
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
  return (
    <input
      {...rest}
      value={v}
      disabled={disabled}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => void commit()}
      onKeyDown={onKey}
      style={inputStyle}
    />
  );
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
    <div id="shop-panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <h2 style={h2Style}>{s.name_th}</h2>
        <Button variant="ghost" size="sm" onClick={onMore} aria-haspopup="dialog" style={{ flexShrink: 0, padding: 0 }}>
          ภาษาอื่นและที่ตั้ง
        </Button>
      </div>
      <Field label="ชื่อร้าน">
        <SavedInput
          name="name_th"
          value={s.name_th}
          disabled={busy}
          onSave={(v) => onPatch({ name_th: v }, `เปลี่ยนชื่อร้านเป็น ${v} แล้ว`)}
        />
      </Field>
      <Field label="ประเภท">
        <Choice<AdminShopRow['kind']>
          label="ประเภทร้าน"
          value={s.kind}
          disabled={busy}
          onChange={(k) => void onPatch({ kind: k }, `${s.name_th}: ประเภท ${KIND_TH[k]}`)}
          options={KIND_OPTIONS.map(([k, t]) => ({ value: k, label: t }))}
        />
      </Field>
      <Field label="รหัสร้าน (ใช้ตอนเข้าสู่ระบบ)">
        <SavedInput
          name="code"
          value={s.code}
          disabled={busy}
          autoCapitalize="characters"
          spellCheck={false}
          transform={(v) => v.toUpperCase().replace(/\s+/g, '-')}
          onSave={(v) => onPatch({ code: v }, `${s.name_th}: รหัสร้าน ${v} แจ้งพนักงานร้านให้ใช้รหัสใหม่`)}
        />
      </Field>
      <section
        aria-labelledby="shop-staff-heading"
        style={{ display: 'flex', flexDirection: 'column', borderTop: `1px solid ${C.line}`, paddingTop: 14 }}
      >
        <h3
          id="shop-staff-heading"
          style={{ margin: '0 0 4px', fontWeight: W.strong, fontSize: T.md, lineHeight: 1.6, color: C.ink }}
        >
          บัญชีพนักงานร้าน
        </h3>
        {s.staff.length === 0 ? (
          <p style={{ margin: '4px 0 8px', fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>
            ร้านนี้ยังไม่มีบัญชีพนักงาน กด &quot;+ เพิ่มพนักงาน&quot; เพื่อให้ร้านเข้าระบบสแกนส่วนลดได้
          </p>
        ) : null}
        {s.staff.map((a) => (
          <div
            key={a.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              padding: '8px 0',
              borderBottom: `1px solid ${C.rowLine}`,
            }}
          >
            <button
              type="button"
              onClick={() => onStaff(a)}
              aria-haspopup="dialog"
              title={`ชื่อผู้ใช้ ${a.username}`}
              style={{
                ...linkBtn,
                display: 'inline-flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 6,
                fontFamily: SANS,
                fontSize: T.sm,
                lineHeight: 1.6,
                color: a.active ? C.ink : C.muted,
                minHeight: 32,
                minWidth: 0,
              }}
            >
              <span>
                {a.display_name} {ROLE_TH[a.role]}
              </span>
              {a.active ? null : <Pill tone="neutral">ปิดบัญชี</Pill>}
            </button>
            <Button
              size="sm"
              disabled={!a.active}
              onClick={() => onReset(a)}
              aria-label={`รีเซ็ตรหัสผ่านของ ${a.display_name}`}
              style={{ flexShrink: 0 }}
            >
              รีเซ็ตรหัส
            </Button>
          </div>
        ))}
        <Button onClick={() => onStaff(null)} aria-haspopup="dialog" style={{ marginTop: 12 }}>
          + เพิ่มพนักงาน
        </Button>
      </section>
    </div>
  );
}

function PanelSkeleton() {
  return (
    <div role="status" aria-label="กำลังโหลดข้อมูลร้าน" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Skeleton width="60%" height={30} />
      {[0, 1, 2].map((i) => (
        <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <Skeleton width="40%" height={21} />
          <Skeleton height={42} radius={RADIUS.md} />
        </div>
      ))}
      <Skeleton width="50%" height={26} />
      <Skeleton height={48} />
      <Skeleton height={48} />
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
      error={<ErrorSlot error={run.error ? shopErrorText(run.error) : null} />}
      onClose={onClose}
      onConfirm={() =>
        run.mutate(
          { id: staff.id },
          {
            onSuccess: (r) =>
              onDone({
                title: 'รหัสผ่านใหม่',
                name: staff.display_name,
                username: staff.username,
                code: shop.code,
                password: r.password,
              }),
          },
        )
      }
    />
  );
}
