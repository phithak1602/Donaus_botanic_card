import { Fragment, useState } from 'react';
import type { AdminRewardRow, AdminTreeView } from '@bcq/shared';
import { isApiError } from '@/api/client';
import {
  useBillDiscount,
  useDeleteReward,
  usePatchReward,
  useSetBillDiscount,
  useSetTree,
  useTree,
  type useAdminRewards,
} from '@/api/adminShops';
import {
  Button,
  ConfirmDialog,
  LoadError,
  ManageMenu,
  Panel,
  SkeletonRows,
  Th,
  cellKey,
  tdStyle,
} from '../_shared/kit';
import Switch from '../_shared/Switch';
import type { ToastMsg } from '../_shared/Toast';
import RewardDialog from './RewardDialog';
import TreePickupDialog from './TreePickupDialog';
import { count, shopErrorText } from './format';
import { Caption, ErrorSlot, Facts, FitTable, useSwitches } from './parts';

export interface TabProps {
  toast: (kind: ToastMsg['kind'], text: string) => void;
}

const DISCOUNT_NAME = 'ส่วนลดค่าบิลที่ร้านค้า';
const TREE_NAME = 'ต้นไม้';
const NO_PICKUP = 'ใส่จุดรับต้นไม้ภาษาไทยก่อนเปิดให้แลก';

const noFile = (r: AdminRewardRow) => r.kind === 'wallpaper' && !r.has_file;

export default function RewardsTab({ list, toast }: TabProps & { list: ReturnType<typeof useAdminRewards> }) {
  const patch = usePatchReward();
  const remove = useDeleteReward();
  const [form, setForm] = useState<{ reward: AdminRewardRow | null } | null>(null);
  const [doomed, setDoomed] = useState<AdminRewardRow | null>(null);
  const rows = list.data;
  const discount = useBillDiscount();
  const setDiscount = useSetBillDiscount();
  const [discountWanted, setDiscountWanted] = useState<boolean | null>(null);

  const tree = useTree();
  const setTree = useSetTree();
  const [treeWanted, setTreeWanted] = useState<boolean | null>(null);
  const [pickupOpen, setPickupOpen] = useState(false);

  const flipTree = async (next: boolean) => {
    if (treeWanted !== null || !tree.data) return;
    setTreeWanted(next);
    try {
      await setTree.mutateAsync({ enabled: next, pickup: tree.data.pickup });
      toast('ok', `${next ? 'เปิดแลก' : 'ปิดแลก'} ${TREE_NAME} แล้ว`);
    } catch (e) {
      toast('err', `${TREE_NAME}: ${next && isApiError(e, 'VALIDATION') ? NO_PICKUP : shopErrorText(e)}`);
    } finally {
      setTreeWanted(null);
    }
  };

  const treeLine = (view: AdminTreeView): string[] => {
    if (view.start_date === null) return ['ยังไม่ได้กำหนดวันเริ่มแจก'];
    if (view.today === null) return ['ยังไม่ถึงวันเริ่มแจก'];
    return [
      `วันนี้แจก ${count(view.today.given)} จาก ${count(view.today.quota)} ต้น`,
      `รวม ${count(view.given_total)} จาก ${count(view.total)} ต้น`,
    ];
  };

  const treeFacts = (view: AdminTreeView): string[] =>
    view.today ? [`ราคาวันนี้ ${count(view.today.price_gp)} GP`, `เหลือ ${count(view.today.left)} ต้น`] : [];

  const flipDiscount = async (next: boolean) => {
    if (discountWanted !== null) return;
    setDiscountWanted(next);
    try {
      await setDiscount.mutateAsync(next);
      toast('ok', `${next ? 'เปิดแลก' : 'ปิดแลก'} ${DISCOUNT_NAME} แล้ว`);
    } catch (e) {
      toast('err', `${DISCOUNT_NAME}: ${shopErrorText(e)}`);
    } finally {
      setDiscountWanted(null);
    }
  };

  const { shown, flip } = useSwitches(async (id, active) => {
    const name = rows?.find((r) => r.id === id)?.name_th ?? '';
    try {
      await patch.mutateAsync({ id, patch: { active } });
      toast('ok', `${active ? 'เปิดแลก' : 'ปิดแลก'} ${name} แล้ว`);
    } catch (e) {
      toast('err', `${name}: ${shopErrorText(e)}`);
    }
  });

  return (
    <Panel
      attached
      label="ของรางวัลแลกด้วย GP"
      note="วอลเปเปอร์โหลดได้ทันทีหลังแลก ของชิ้นอื่นให้ร้านสแกน QR"
      actions={
        <Button variant="primary" aria-haspopup="dialog" onClick={() => setForm({ reward: null })}>
          เพิ่มของรางวัล
        </Button>
      }
    >
      {rows ? (
        <FitTable label="ของรางวัลแลกด้วย GP" minWidth={680}>
          <thead>
            <tr>
              <Th>ของรางวัล</Th>
              <Th align="right" className="shops-wide" style={{ width: 110 }}>
                ใช้ GP
              </Th>
              <Th align="right" className="shops-wide" style={{ width: 130 }}>
                คงเหลือ
              </Th>
              <Th align="center" className="shops-end" style={{ width: 120 }}>
                เปิดแลก
              </Th>
              <Th className="shops-end" style={{ width: 60 }}>
                <span className="sr-only">จัดการ</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={cellKey()}>
                {DISCOUNT_NAME}
                <Facts items={['ผู้เล่นเลือกจำนวน GP เอง', 'ไม่จำกัดจำนวน']} />
              </td>
              <td className="shops-wide" style={tdStyle('right')}>
                เลือกเอง
              </td>
              <td className="shops-wide" style={tdStyle('right')}>
                ไม่จำกัด
              </td>
              <td style={tdStyle('center')}>
                <Switch
                  label={`เปิดให้แลก ${DISCOUNT_NAME}`}
                  checked={discountWanted ?? discount.data?.enabled ?? false}
                  disabled={!discount.data}
                  onChange={(next) => void flipDiscount(next)}
                />
              </td>
              <td style={tdStyle('right')} />
            </tr>
            <tr>
              <td style={cellKey()}>
                {TREE_NAME}
                <div style={{ minHeight: 23 }}>
                  <Caption>
                    {tree.data
                      ? treeLine(tree.data).map((item, i) => (
                          <Fragment key={i}>
                            {i ? ' ' : null}
                            <span style={{ display: 'inline-block', maxWidth: '100%' }}>{item}</span>
                          </Fragment>
                        ))
                      : null}
                  </Caption>
                </div>
                {tree.data && tree.data.today ? <Facts items={treeFacts(tree.data)} /> : null}
                <Button
                  size="sm"
                  tone="soft"
                  aria-haspopup="dialog"
                  disabled={!tree.data}
                  onClick={() => setPickupOpen(true)}
                >
                  แก้จุดรับต้นไม้
                </Button>
              </td>
              <td className="shops-wide" style={tdStyle('right')}>
                {tree.data?.today ? count(tree.data.today.price_gp) : '-'}
              </td>
              <td className="shops-wide" style={tdStyle('right')}>
                {tree.data?.today ? count(tree.data.today.left) : '-'}
              </td>
              <td style={tdStyle('center')}>
                <Switch
                  label={`เปิดให้แลก ${TREE_NAME}`}
                  checked={treeWanted ?? tree.data?.enabled ?? false}
                  disabled={!tree.data}
                  onChange={(next) => void flipTree(next)}
                />
              </td>
              <td style={tdStyle('right')} />
            </tr>
            {rows.map((r) => (
              <tr key={r.id}>
                <td style={cellKey()}>
                  {r.name_th}
                  <Facts
                    items={[`${count(r.cost_gp)} GP`, r.stock === null ? 'ไม่จำกัดจำนวน' : `เหลือ ${count(r.stock)} ชิ้น`]}
                  />
                  {noFile(r) ? <Caption>ยังไม่มีไฟล์ ผู้เล่นยังไม่เห็น</Caption> : null}
                </td>
                <td className="shops-wide" style={tdStyle('right')}>
                  {count(r.cost_gp)}
                </td>
                <td className="shops-wide" style={tdStyle('right')}>
                  {r.stock === null ? 'ไม่จำกัด' : count(r.stock)}
                </td>
                <td style={tdStyle('center')}>
                  <Switch
                    label={`เปิดให้แลก ${r.name_th}`}
                    checked={!noFile(r) && shown(r.id, r.active)}
                    disabled={noFile(r)}
                    title={noFile(r) ? 'เพิ่มไฟล์ที่ผู้เล่นจะได้ก่อน' : undefined}
                    onChange={(next) => void flip(r.id, next)}
                  />
                </td>
                <td style={tdStyle('right')}>
                  <ManageMenu
                    label={`จัดการ ${r.name_th}`}
                    items={[
                      { label: 'แก้ไข', icon: 'pencil', onSelect: () => setForm({ reward: r }) },
                      { label: 'ลบ', icon: 'trash', danger: true, onSelect: () => setDoomed(r) },
                    ]}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </FitTable>
      ) : list.isError ? (
        <LoadError error={list.error} onRetry={() => void list.refetch()} retrying={list.isFetching} />
      ) : (
        <SkeletonRows rows={6} height={59} label="กำลังโหลดของรางวัล" />
      )}

      {form ? (
        <RewardDialog
          reward={form.reward}
          onClose={() => setForm(null)}
          onDone={(message) => {
            setForm(null);
            toast('ok', message);
          }}
        />
      ) : null}
      {pickupOpen && tree.data ? (
        <TreePickupDialog
          enabled={tree.data.enabled}
          pickup={tree.data.pickup}
          onClose={() => setPickupOpen(false)}
          onDone={(message) => {
            setPickupOpen(false);
            toast('ok', message);
          }}
        />
      ) : null}
      {doomed ? (
        <ConfirmDialog
          open
          danger
          title="ลบของรางวัลนี้?"
          sub={doomed.name_th}
          body={
            <>
              <p style={{ margin: 0 }}>
                ของรางวัลจะหายจากเกมทันที
                {doomed.redeemed ? ` คนที่แลกไปแล้ว ${count(doomed.redeemed)} ชิ้นไม่เสียสิทธิ์` : ' และเอากลับมาไม่ได้'}
              </p>
              <p style={{ margin: '8px 0 0' }}>ถ้าต้องการพักไว้ชั่วคราว ให้ปิดสวิตช์ เปิดแลก แทน</p>
            </>
          }
          confirmLabel="ลบของรางวัล"
          busy={remove.isPending}
          error={<ErrorSlot error={remove.error ? shopErrorText(remove.error) : null} />}
          onClose={() => {
            remove.reset();
            setDoomed(null);
          }}
          onConfirm={() =>
            remove.mutate(doomed.id, {
              onSuccess: () => {
                setDoomed(null);
                toast('ok', `ลบ ${doomed.name_th} แล้ว`);
              },
            })
          }
        />
      ) : null}
    </Panel>
  );
}
