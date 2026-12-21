import { useState } from 'react';
import type { AdminShopRow, AdminShopsStats } from '@bcq/shared';
import { adminShopsCsvUrl, usePatchShop, type useAdminShops } from '@/api/adminShops';
import {
  Button,
  EmptyState,
  LoadError,
  ManageMenu,
  Panel,
  Skeleton,
  SkeletonRows,
  Th,
  buttonClass,
  buttonStyle,
  cellKey,
  tdStyle,
  type DateRange,
} from '../_shared/kit';
import Switch from '../_shared/Switch';
import type { TabProps } from './RewardsTab';
import ShopDialog from './ShopDialog';
import StaffDialog from './StaffDialog';
import { KIND_TH, baht, count, shopErrorText } from './format';
import { Caption, Facts, FitTable, useSwitches } from './parts';

export interface ShopsTabProps extends TabProps {
  list: ReturnType<typeof useAdminShops>;
  stats: AdminShopsStats | undefined;
  range: DateRange;
}

const NONE = { count: 0, discount_baht: 0 };

export default function ShopsTab({ list, stats, range, toast }: ShopsTabProps) {
  const patch = usePatchShop();
  const [form, setForm] = useState<{ shop: AdminShopRow | null } | null>(null);
  const [staffOf, setStaffOf] = useState<number | null>(null);
  const shops = list.data?.shops;
  const staffShop = shops?.find((s) => s.id === staffOf);

  const { shown, flip } = useSwitches(async (id, active) => {
    const name = shops?.find((s) => s.id === id)?.name_th ?? '';
    try {
      await patch.mutateAsync({ id, patch: { active } });
      toast('ok', active ? `${name} กลับมาร่วมรายการแล้ว` : `พัก ${name} แล้ว ร้านสแกน QR ไม่ได้จนกว่าจะเปิดอีกครั้ง`);
    } catch (e) {
      toast('err', `${name}: ${shopErrorText(e)}`);
    }
  });

  const used = (id: number) => stats?.shops.find((s) => s.id === id) ?? NONE;
  const waiting = (
    <div style={{ height: 26, display: 'flex', alignItems: 'center' }}>
      <Skeleton width={56} style={{ marginLeft: 'auto' }} />
    </div>
  );

  return (
    <Panel
      attached
      label="ร้านค้า"
      note="ปิดสวิตช์เพื่อพักร้านชั่วคราว ร้านที่พักไว้จะสแกน QR ไม่ได้"
      actions={
        <>
          <a
            href={adminShopsCsvUrl(range)}
            download={`shops-${range.from}_${range.to}.csv`}
            className={buttonClass('secondary')}
            style={buttonStyle('secondary')}
          >
            ส่งออก CSV
          </a>
          <Button variant="primary" aria-haspopup="dialog" onClick={() => setForm({ shop: null })}>
            เพิ่มร้าน
          </Button>
        </>
      }
    >
      {shops ? (
        shops.length ? (
          <FitTable label="ร้านค้า" minWidth={760}>
            <thead>
              <tr>
                <Th>ร้าน</Th>
                <Th align="right" className="shops-wide" style={{ width: 90 }}>
                  พนักงาน
                </Th>
                <Th align="right" className="shops-wide" style={{ width: 110 }}>
                  ใช้ส่วนลด
                </Th>
                <Th align="right" className="shops-wide" style={{ width: 150 }}>
                  ยอดส่วนลด
                </Th>
                <Th align="center" className="shops-end" style={{ width: 120 }}>
                  ร่วมรายการ
                </Th>
                <Th className="shops-end" style={{ width: 60 }}>
                  <span className="sr-only">จัดการ</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {shops.map((s) => (
                <tr key={s.id}>
                  <td style={cellKey()}>
                    {s.name_th}
                    <Caption>{KIND_TH[s.kind]}</Caption>
                    <Facts
                      waiting={!stats}
                      items={[`ใช้ ${count(used(s.id).count)} ครั้ง`, `รวม ${baht(used(s.id).discount_baht)}`]}
                    />
                  </td>
                  <td className="shops-wide" style={tdStyle('right')}>
                    {count(s.staff.filter((a) => a.active).length)} คน
                  </td>
                  <td className="shops-wide" style={tdStyle('right')}>
                    {stats ? `${count(used(s.id).count)} ครั้ง` : waiting}
                  </td>
                  <td className="shops-wide" style={{ ...tdStyle('right'), whiteSpace: 'nowrap' }}>
                    {stats ? baht(used(s.id).discount_baht) : waiting}
                  </td>
                  <td style={tdStyle('center')}>
                    <Switch
                      label={`ร่วมรายการ ${s.name_th}`}
                      checked={shown(s.id, s.active)}
                      onChange={(next) => void flip(s.id, next)}
                    />
                  </td>
                  <td style={tdStyle('right')}>
                    <ManageMenu
                      label={`จัดการ ${s.name_th}`}
                      items={[
                        { label: 'แก้ไขข้อมูลร้าน', icon: 'pencil', onSelect: () => setForm({ shop: s }) },
                        { label: 'พนักงานร้าน', icon: 'users', onSelect: () => setStaffOf(s.id) },
                      ]}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </FitTable>
        ) : (
          <EmptyState title="ยังไม่มีร้าน" hint="กดเพิ่มร้านด้านบน แล้วเพิ่มพนักงานร้านเพื่อให้สแกน QR ของผู้เล่นได้" />
        )
      ) : list.isError ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} retrying={list.isFetching} />
      ) : (
        <SkeletonRows rows={4} height={63} label="กำลังโหลดร้าน" />
      )}

      {form ? (
        <ShopDialog
          shop={form.shop}
          onClose={() => setForm(null)}
          onDone={(message) => {
            setForm(null);
            toast('ok', message);
          }}
        />
      ) : null}
      {staffShop ? <StaffDialog shop={staffShop} onClose={() => setStaffOf(null)} toast={toast} /> : null}
    </Panel>
  );
}
