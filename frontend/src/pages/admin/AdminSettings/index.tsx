// AdminSettings (/admin/settings, admin only), design: handoff/design/screens/AdminSettings.dc.html (docs/02, docs/08).
// Every business number of the game lives in `settings` (prices, languages, GP rate and sources, rank prizes, ATK table,
// back-office thresholds; mini-game difficulty moved to each station's page /admin/stations/:target). Edits stay on
// this page until "เผยแพร่การเปลี่ยนแปลง": one PUT /admin/settings with every changed key (all or nothing, history +
// audit, server cache reloaded) + a PATCH per changed reward item. New runs use the new values. Below the design:
// back-office numbers, legal documents + receipt issuer (Legal.tsx) and the change history.
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  expectedRunGp,
  type AdminRewardPatch,
  type AdminRewardRow,
  type AtkTable,
  type GpRate,
  type GpSources,
  type GroupSizes,
  type Lang,
  type LanguageSettings,
  type LegalDocsSetting,
  type Mode,
  type ParkHours,
  type Prices,
  type ReceiptSetting,
  type RedeemSettings,
} from '@bcq/shared';
import { useAdminSettings, useSaveSettings } from '@/api/adminFinance';
import { useStaffMe } from '@/api/walk';
import { useAdminRewards, usePatchReward } from '@/api/adminShops';
import { isApiError } from '@/api/client';
import { AdminShell, useSessionExpired, useShellHead } from '../_shared/AdminShell';
import { ConfirmDialog } from '../_shared/Dialog';
import { Toast, useToast } from '../_shared/Toast';
import Choice from '../_shared/Choice';
import { C, MODE_TH, NUM, T, W, errorText } from '../_shared/ui';
import {
  Button,
  Card,
  EmptyState,
  Field,
  LoadError,
  Panel,
  SkeletonRows,
  TableWrap,
  Th,
  inputStyle,
  tdStyle,
  cellKey,
} from '../_shared/kit';
import { fmt, money } from '../AdminFinance/format';
import { BOARD_TH, PrizeDialog, RewardDialog, type Prize } from './Dialogs';
import { KEY_TH, SettingsHistory } from './History';
import { LegalReceiptSection } from './Legal';
import { NumField, WarnSlot, cellBox, check, checkRow, formGrid, h3, note, numBox } from './fields';

export default function AdminSettings() {
  return (
    <AdminShell active="settings" title="ตั้งค่าระบบ">
      <SettingsPage />
    </AdminShell>
  );
}

type Values = Record<string, unknown>;
type Languages = LanguageSettings & { auto_detect?: boolean };
interface AdminNumbers {
  busy_players: number;
  bar_max_players: number;
  camera_issue_pct: number;
  camera_issue_min_plays: number;
  gp_adjust_max: number;
}
interface PaymentNumbers {
  promptpay_qr_minutes: number;
  card_pending_minutes: number;
}

/** key-order independent JSON (a value edited back to what it was is not a change) */
function canon(v: unknown): string {
  const sort = (x: unknown): unknown =>
    Array.isArray(x)
      ? x.map(sort)
      : x && typeof x === 'object'
        ? Object.fromEntries(
            Object.keys(x)
              .sort()
              .map((k) => [k, sort((x as Values)[k])]),
          )
        : x;
  return JSON.stringify(sort(v) ?? null);
}
const hasNaN = (v: unknown) =>
  JSON.stringify(v, (_k, x: unknown) => (typeof x === 'number' && !Number.isFinite(x) ? '\u0000NaN' : x)).includes(
    '\u0000NaN',
  );

function saveError(e: unknown): string {
  if (isApiError(e, 'SETTINGS_INVALID')) {
    const d = e.details as { key?: string; issues?: { path: (string | number)[]; message: string }[] } | undefined;
    const i = d?.issues?.[0];
    return `ค่าใน "${KEY_TH[d?.key ?? ''] ?? d?.key}" ไม่ถูกต้อง${i ? ` (${[...i.path].join('.') || 'ค่า'}: ${i.message})` : ''} ยังไม่มีค่าใดถูกเปลี่ยน`;
  }
  if (isApiError(e, 'SETTING_NOT_FOUND')) return 'ไม่พบค่าที่จะแก้ (ฐานข้อมูลยังไม่มีค่านี้) ยังไม่มีค่าใดถูกเปลี่ยน';
  return errorText(e);
}

const LANG_TH: Record<Lang, string> = { th: 'ไทย', en: 'English', zh: '中文' };
const SUBTITLE = 'แก้แล้วกดเผยแพร่ มีผลทันที ผลเล่นและแต้มที่ได้ไปแล้วไม่เปลี่ยน';
const PUBLISH = 'เผยแพร่การเปลี่ยนแปลง';
const REWARD_FIELDS = ['cost_gp', 'stock', 'active'] as const;

function SettingsPage() {
  const q = useAdminSettings();
  useSessionExpired(q.error);
  useShellHead({ updatedAt: q.dataUpdatedAt || undefined });
  const rewardsQ = useAdminRewards();
  const save = useSaveSettings();
  const patchReward = usePatchReward();
  const [edits, setEdits] = useState<Values>({});
  const [rEdits, setREdits] = useState<Record<number, AdminRewardPatch>>({});
  const [toast, showToast, clearToast] = useToast();
  const [confirm, setConfirm] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [atkEdit, setAtkEdit] = useState(false);
  const [prizeAt, setPrizeAt] = useState<number | 'new' | null>(null);
  const [addReward, setAddReward] = useState(false);

  const tester = useStaffMe().data?.role === 'admin';

  const values = q.data?.values;
  const dirtyKeys = values ? Object.keys(edits).filter((k) => canon(edits[k]) !== canon(values[k])) : [];
  const rewards = [...(rewardsQ.data ?? [])].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
  const rewardChanged = (r: AdminRewardRow) => {
    const p = rEdits[r.id];
    return !!p && REWARD_FIELDS.some((f) => f in p && !Object.is(p[f], r[f]));
  };
  const dirtyRewards = rewards.filter(rewardChanged);
  const count = dirtyKeys.length + dirtyRewards.length;

  useEffect(() => {
    if (!count) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [count]);

  if (!values) {
    return (
      <>
        <Panel label={PUBLISH} note={SUBTITLE} style={{ minHeight: 100, justifyContent: 'center' }} />
        {q.isError ? (
          <LoadError error={q.error} onRetry={() => void q.refetch()} retrying={q.isFetching} />
        ) : (
          <SettingsSkeleton />
        )}
      </>
    );
  }

  const v = <T,>(k: string): T => (k in edits ? edits[k] : values[k]) as T;
  const put = (k: string, next: unknown) => setEdits((e) => ({ ...e, [k]: next }));
  const rv = <F extends (typeof REWARD_FIELDS)[number]>(r: AdminRewardRow, f: F): AdminRewardRow[F] =>
    (rEdits[r.id] && f in rEdits[r.id] ? rEdits[r.id][f] : r[f]) as AdminRewardRow[F];
  const putReward = (id: number, patch: AdminRewardPatch) => setREdits((e) => ({ ...e, [id]: { ...e[id], ...patch } }));

  const openPublish = () => {
    if (!count) return showToast('ok', 'ยังไม่มีค่าที่เปลี่ยน');
    if (dirtyKeys.some((k) => hasNaN(edits[k])) || dirtyRewards.some((r) => hasNaN(rEdits[r.id]))) {
      return showToast('err', 'มีช่องที่ตัวเลขยังไม่ถูกต้อง (กรอบสีแดง) แก้ก่อนเผยแพร่');
    }
    setProblem('');
    setConfirm(true);
  };

  const publish = async () => {
    setBusy(true);
    setProblem('');
    try {
      if (dirtyKeys.length) {
        await save.mutateAsync({
          changes: Object.fromEntries(dirtyKeys.map((k) => [k, edits[k]])),
          note: noteText.trim() || undefined,
        });
      }
      setEdits({});
    } catch (e) {
      setProblem(saveError(e));
      setBusy(false);
      return;
    }
    const failed: number[] = [];
    for (const r of dirtyRewards) {
      const p = rEdits[r.id];
      try {
        await patchReward.mutateAsync({
          id: r.id,
          patch: Object.fromEntries(REWARD_FIELDS.filter((f) => f in p).map((f) => [f, p[f]])),
        });
      } catch {
        failed.push(r.id);
      }
    }
    setREdits((e) => Object.fromEntries(Object.entries(e).filter(([id]) => failed.includes(Number(id)))));
    setBusy(false);
    setConfirm(false);
    setNoteText('');
    setAtkEdit(false);
    if (failed.length) showToast('err', `บันทึกค่าเกมแล้ว แต่ของรางวัล ${failed.length} รายการยังไม่ถูกบันทึก ลองเผยแพร่อีกครั้ง`);
    else showToast('ok', 'เผยแพร่แล้ว มีผลทันที');
  };

  const prices = v<Prices | undefined>('prices');
  const groups = v<GroupSizes | undefined>('group_sizes');
  const lang = v<Languages>('languages');
  const rate = v<GpRate | undefined>('gp_rate');
  const redeem = v<RedeemSettings | undefined>('redeem');
  const gp = v<GpSources | undefined>('gp_sources');
  const prizes = v<Prize[]>('rank_prizes') ?? [];
  const atk = v<AtkTable | undefined>('atk_table');
  const adminN = v<AdminNumbers | undefined>('admin');
  const payN = v<PaymentNumbers | undefined>('payment');
  const legal = v<LegalDocsSetting | undefined>('legal_docs');
  const receipt = v<ReceiptSetting | undefined>('receipt');
  const park = v<ParkHours | undefined>('park_hours');

  return (
    <>
      <Panel
        label={PUBLISH}
        note={SUBTITLE}
        actions={
          <>
            <Button
              disabled={!count}
              aria-hidden={!count || undefined}
              onClick={() => {
                setEdits({});
                setREdits({});
                setAtkEdit(false);
              }}
              style={{ visibility: count ? 'visible' : 'hidden' }}
            >
              ยกเลิกที่แก้
            </Button>
            <Button variant="accent" onClick={openPublish} style={{ ...NUM, minWidth: 220 }}>
              {PUBLISH}
              {count ? ` (${count})` : ''}
            </Button>
          </>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20 }}>
        {prices ? <PricesCard prices={prices} groups={groups} onChange={(p) => put('prices', p)} /> : null}
        <LanguagesCard lang={lang} onChange={(l) => put('languages', l)} />
        {rate && redeem && atk && gp && prices ? (
          <GpCard
            rate={rate}
            redeem={redeem}
            onRate={(r) => put('gp_rate', r)}
            onRedeem={(r) => put('redeem', r)}
            estimate={estimate(atk, gp, rate, prices)}
          />
        ) : null}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
        {gp ? (
          <Card title="ที่มาของ GP" style={{ flex: '1 1 420px' }}>
            <GpSourcesTable gp={gp} onChange={(g) => put('gp_sources', g)} />
          </Card>
        ) : null}
        <Card
          title="ของรางวัลแลกด้วย GP"
          style={{ flex: '1 1 420px' }}
          actions={
            <Button size="sm" onClick={() => setAddReward(true)}>
              + เพิ่มของ
            </Button>
          }
        >
          {rewardsQ.isError ? (
            <LoadError error={rewardsQ.error} onRetry={() => void rewardsQ.refetch()} retrying={rewardsQ.isFetching} />
          ) : rewardsQ.isPending ? (
            <SkeletonRows rows={4} />
          ) : rewards.length === 0 ? (
            <EmptyState title="ยังไม่มีของรางวัล" hint="กด + เพิ่มของ เพื่อเพิ่มของรางวัลชิ้นแรก ของใหม่จะปิดแลกไว้ก่อน" />
          ) : (
            <TableWrap label="ของรางวัลแลกด้วย GP" minWidth={360} maxHeight="none">
              <thead>
                <tr>
                  <Th>ของรางวัล</Th>
                  <Th>GP</Th>
                  <Th>คงเหลือ</Th>
                  <Th>เปิดแลก</Th>
                </tr>
              </thead>
              <tbody>
                {rewards.map((r) => (
                  <tr key={r.id} style={{ background: rewardChanged(r) ? C.subtle : undefined }}>
                    <td style={tdStyle()}>{r.name_th}</td>
                    <td style={{ ...tdStyle(), padding: '6px 12px' }}>
                      <NumField
                        label={`GP ${r.name_th}`}
                        value={rv(r, 'cost_gp')}
                        onChange={(n) => putReward(r.id, { cost_gp: n ?? NaN })}
                      />
                    </td>
                    <td style={{ ...tdStyle(), padding: '6px 12px' }}>
                      <NumField
                        label={`คงเหลือ ${r.name_th}`}
                        nullable
                        value={rv(r, 'stock')}
                        onChange={(n) => putReward(r.id, { stock: n })}
                        style={{ width: 80 }}
                      />
                    </td>
                    <td style={tdStyle()}>
                      <input
                        type="checkbox"
                        aria-label={`เปิดแลก ${r.name_th}`}
                        checked={rv(r, 'active')}
                        onChange={(e) => putReward(r.id, { active: e.target.checked })}
                        style={check}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </Card>
      </div>

      <Card
        title="รางวัลอันดับ (กระดานคะแนน)"
        actions={
          <Button size="sm" onClick={() => setPrizeAt('new')}>
            + เพิ่มรางวัล
          </Button>
        }
      >
        <p style={{ ...note, margin: '0 0 10px' }}>
          กระดานคะแนนแยกตามระดับ ง่าย กลาง ยาก ตารางนี้ใช้กับทุกระดับแยกกัน เช่น อันดับ 1 รายวัน ได้รางวัลระดับละหนึ่งคน
        </p>
        {prizes.length === 0 ? (
          <EmptyState title="ยังไม่มีรางวัลอันดับ" hint="กด + เพิ่มรางวัล เพื่อตั้ง GP โบนัสหรือของรางวัลให้ผู้ที่ติดอันดับ" />
        ) : (
          <TableWrap label="รางวัลอันดับ" minWidth={640} maxHeight="none">
            <colgroup>
              {['16.9%', '13.4%', '14.6%', '39.5%', '15.6%'].map((w, i) => (
                <col key={i} style={{ width: w }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <Th>กระดาน</Th>
                <Th>อันดับ</Th>
                <Th>GP โบนัส</Th>
                <Th>ของรางวัล</Th>
                <Th>จำนวนคงเหลือ</Th>
              </tr>
            </thead>
            <tbody>
              {prizes.map((p, i) => {
                const name = `${BOARD_TH[p.board] ?? p.board} อันดับ ${p.ranks.replace('-', '–')}`;
                const set = (patch: Partial<Prize>) =>
                  put(
                    'rank_prizes',
                    prizes.map((x, j) => (j === i ? { ...x, ...patch } : x)),
                  );
                return (
                  <tr key={i}>
                    <td style={cellKey()}>{BOARD_TH[p.board] ?? p.board}</td>
                    <td style={tdStyle()}>อันดับ {p.ranks.replace('-', '–')}</td>
                    <td style={{ ...tdStyle(), padding: '6px 12px' }}>
                      <NumField
                        label={`GP โบนัส ${name}`}
                        value={p.gp}
                        onChange={(n) => set({ gp: n ?? NaN })}
                        style={{ width: 80 }}
                      />
                    </td>
                    <td style={{ ...tdStyle(), padding: '6px 12px' }}>
                      <input
                        aria-label={`ของรางวัล ${name}`}
                        value={p.item ?? ''}
                        placeholder="—"
                        maxLength={120}
                        onChange={(e) => {
                          const item = e.target.value;
                          const { item: _old, ...rest } = p;
                          put(
                            'rank_prizes',
                            prizes.map((x, j) => (j === i ? (item ? { ...rest, item } : rest) : x)),
                          );
                        }}
                        style={{ ...cellBox, width: 220, ...NUM }}
                      />
                    </td>
                    <td style={tdStyle()}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span>{p.stock == null ? '—' : fmt(p.stock)}</span>
                        <span style={{ display: 'flex', gap: 4 }}>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setPrizeAt(i)}
                            aria-label={`แก้ ${name}`}
                            style={{ color: C.label }}
                          >
                            แก้ไข
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              put(
                                'rank_prizes',
                                prizes.filter((_x, j) => j !== i),
                              )
                            }
                            aria-label={`ลบ ${name}`}
                            style={{ color: C.danger }}
                          >
                            ลบ
                          </Button>
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </Card>

      {atk ? (
        <Card
          title="ตาราง ATK ตามโหมดและขั้น"
          actions={
            <Button size="sm" onClick={() => setAtkEdit((e) => !e)} aria-pressed={atkEdit} style={{ minWidth: 110 }}>
              {atkEdit ? 'เสร็จ' : 'แก้ไขตาราง'}
            </Button>
          }
        >
          <AtkEditor atk={atk} edit={atkEdit} onChange={(a) => put('atk_table', a)} />
        </Card>
      ) : null}

      <p style={{ margin: 0, fontSize: T.sm, lineHeight: 1.6, color: C.muted }}>
        ค่าความยากย้ายไปอยู่ในหน้าจัดการแต่ละด่าน <Link to="/admin/stations">ไปที่ตารางสถานี</Link>
      </p>

      <BackOffice
        admin={adminN}
        pay={payN}
        redeem={redeem}
        park={park}
        tester={tester}
        onAdmin={(a) => put('admin', a)}
        onPay={(p) => put('payment', p)}
        onRedeem={(r) => put('redeem', r)}
        onPark={(h) => put('park_hours', h)}
      />

      <LegalReceiptSection
        legal={legal}
        receipt={receipt}
        onLegal={(l) => put('legal_docs', l)}
        onReceipt={(r) => put('receipt', r)}
      />

      <SettingsHistory />

      <ConfirmDialog
        open={confirm}
        title="เผยแพร่การเปลี่ยนแปลง"
        body={
          <>
            <div>เปลี่ยน {count} รายการ มีผลทันทีเมื่อกดเผยแพร่ ผลเล่นและแต้มที่ได้ไปแล้วไม่เปลี่ยน</div>
            <ul style={{ margin: '6px 0', paddingLeft: 20 }}>
              {dirtyKeys.map((k) => (
                <li key={k}>{KEY_TH[k] ?? k}</li>
              ))}
              {dirtyRewards.map((r) => (
                <li key={`r${r.id}`}>ของรางวัล: {r.name_th}</li>
              ))}
            </ul>
            <Field label="บันทึกเหตุผล (ถ้ามี)">
              <textarea
                aria-label="บันทึกเหตุผล (ถ้ามี)"
                placeholder="เช่น ปรับราคาตามประกาศ"
                value={noteText}
                maxLength={255}
                onChange={(e) => setNoteText(e.target.value)}
                style={{ ...inputStyle, height: 64, padding: '10px 12px', resize: 'vertical' }}
              />
            </Field>
          </>
        }
        confirmLabel="เผยแพร่"
        busy={busy}
        error={<WarnSlot msg={problem} style={{ fontSize: T.sm }} />}
        onConfirm={() => void publish()}
        onClose={() => !busy && setConfirm(false)}
      />
      <PrizeDialog
        open={prizeAt != null}
        prize={typeof prizeAt === 'number' ? (prizes[prizeAt] ?? null) : null}
        onClose={() => setPrizeAt(null)}
        onSave={(p) =>
          put(
            'rank_prizes',
            typeof prizeAt === 'number' ? prizes.map((x, j) => (j === prizeAt ? p : x)) : [...prizes, p],
          )
        }
      />
      <RewardDialog
        open={addReward}
        onClose={() => setAddReward(false)}
        onDone={(n) => showToast('ok', `เพิ่ม "${n}" แล้ว (ยังปิดแลก)`)}
      />
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}

function SettingsSkeleton() {
  return (
    <>
      <Card title="ภาษา">
        <SkeletonRows rows={4} height={42} />
      </Card>
      <Card title="ประวัติการเปลี่ยนค่า">
        <SkeletonRows rows={8} />
      </Card>
    </>
  );
}

function PricesCard({
  prices,
  groups,
  onChange,
}: {
  prices: Prices;
  groups: GroupSizes | undefined;
  onChange: (p: Prices) => void;
}) {
  const rows: [keyof Prices, string][] = [
    ['solo_adult', 'คนเดียว ผู้ใหญ่'],
    ['solo_child', 'คนเดียว เด็ก'],
    ['team', 'ทีม'],
    ['school', 'โรงเรียน'],
  ];
  return (
    <Card title="ราคาต่อคน (บาท)">
      <div style={formGrid(130)}>
        {rows.map(([k, label]) => (
          <Field key={k} label={label}>
            <NumField
              label={`ราคา ${label}`}
              value={prices[k]}
              onChange={(n) => onChange({ ...prices, [k]: n ?? NaN })}
              style={numBox}
            />
          </Field>
        ))}
      </div>
      {groups ? (
        <div style={note}>
          ทีม {groups.team.min}–{groups.team.max ?? 'ไม่จำกัด'} คน โรงเรียนขั้นต่ำ {groups.school.min} คน เด็กต่ำกว่า 15 ปี
        </div>
      ) : null}
    </Card>
  );
}

function LanguagesCard({ lang, onChange }: { lang: Languages; onChange: (l: Languages) => void }) {
  const toggle = (l: Lang, on: boolean) => {
    const enabled = on ? [...lang.enabled, l] : lang.enabled.filter((x) => x !== l);
    const ok = (x: Lang) => (enabled.includes(x) ? x : 'th');
    onChange({
      ...lang,
      enabled: (['th', 'en', 'zh'] as Lang[]).filter((x) => enabled.includes(x)),
      default: ok(lang.default),
      fallback: ok(lang.fallback),
    });
  };
  return (
    <Card title="ภาษา">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
        {(['th', 'en', 'zh'] as Lang[]).map((l) => (
          <label key={l} style={checkRow}>
            <input
              type="checkbox"
              checked={l === 'th' || lang.enabled.includes(l)}
              disabled={l === 'th'}
              onChange={(e) => toggle(l, e.target.checked)}
              style={check}
            />
            {l === 'zh' ? <span lang="zh-Hans">中文（简体）</span> : LANG_TH[l]}
          </label>
        ))}
      </div>
      <Field label="ภาษาเริ่มต้น">
        <Choice<Lang | 'auto'>
          label="ภาษาเริ่มต้น"
          value={lang.auto_detect ? 'auto' : lang.default}
          onChange={(v) =>
            onChange(v === 'auto' ? { ...lang, auto_detect: true } : { ...lang, auto_detect: false, default: v })
          }
          options={[
            { value: 'auto', label: 'ตามภาษาเครื่อง' },
            ...lang.enabled.map((l) => ({ value: l, label: LANG_TH[l] })),
          ]}
        />
      </Field>
      <Field label="ภาษาสำรองเมื่อยังไม่แปล">
        <Choice<Lang>
          label="ภาษาสำรองเมื่อยังไม่แปล"
          value={lang.fallback}
          onChange={(fallback) => onChange({ ...lang, fallback })}
          options={(['en', 'th', 'zh'] as Lang[])
            .filter((l) => lang.enabled.includes(l))
            .map((l) => ({ value: l, label: LANG_TH[l] }))}
        />
      </Field>
      <div style={note}>ภาษาไทยปิดไม่ได้ ผู้เล่นเปลี่ยนภาษาเองได้ที่หน้าแรกและหน้าตั้งค่า</div>
    </Card>
  );
}

/** GDD v0.3 §6 "เล่นทั่วไป": step 7 everywhere, 2 explorer cards, 7 quiz answers right, 5 signs scanned, all 10 stations */
function estimate(atk: AtkTable, gp: GpSources, rate: GpRate, prices: Prices): string | null {
  const run = (mode: Mode) =>
    expectedRunGp(
      {
        mode,
        step: 7,
        stations: 10,
        explorerCards: 2,
        explorerStep: 7,
        quizCorrect: 7,
        signsScanned: 5,
        allTen: true,
        setBonus: false,
      },
      { atk_table: atk, gp_sources: gp },
    );
  const baht = (mode: Mode) => (run(mode) * rate.baht) / rate.gp;
  const pct = (mode: Mode) => Math.round((baht(mode) / prices.solo_adult) * 100);
  const out = [pct('easy'), pct('hard'), Math.floor(baht('medium'))];
  if (out.some((n) => !Number.isFinite(n))) return null;
  return `ผู้เล่นทั่วไปได้ส่วนลดคืนราว ${out[0]}–${out[1]}% ของค่าเล่น (ปานกลาง ≈ ${money(out[2])} บาท)`;
}

function GpCard({
  rate,
  redeem,
  onRate,
  onRedeem,
  estimate: text,
}: {
  rate: GpRate;
  redeem: RedeemSettings;
  onRate: (r: GpRate) => void;
  onRedeem: (r: RedeemSettings) => void;
  estimate: string | null;
}) {
  return (
    <Card title="แต้ม GP และส่วนลด">
      <div style={formGrid(140)}>
        <Field label={`มูลค่า ${fmt(rate.gp)} GP (บาท)`}>
          <NumField
            label={`มูลค่า ${rate.gp} GP เป็นบาท`}
            value={rate.baht}
            onChange={(n) => onRate({ ...rate, baht: n ?? NaN })}
            style={numBox}
          />
        </Field>
        <Field label="แลกขั้นต่ำ (GP)">
          <NumField
            label="แลกขั้นต่ำ (GP)"
            value={redeem.min_gp}
            onChange={(n) => onRedeem({ ...redeem, min_gp: n ?? NaN })}
            style={numBox}
          />
        </Field>
        <Field label="ส่วนลดสูงสุดต่อบิล (%)">
          <NumField
            label="ส่วนลดสูงสุดต่อบิล (%)"
            value={redeem.max_bill_pct}
            onChange={(n) => onRedeem({ ...redeem, max_bill_pct: n ?? NaN })}
            style={numBox}
          />
        </Field>
      </div>
      <div style={{ ...NUM, paddingTop: 12, borderTop: `1px solid ${C.rowLine}`, fontSize: T.sm, lineHeight: 1.6 }}>
        <div style={{ color: C.ink }}>{text ?? 'ใส่ตัวเลขให้ครบเพื่อดูค่าประมาณ'}</div>
        <div style={{ color: C.muted }}>
          ประมาณจากการเล่นทั่วไป: ขั้น 7 ทุกสถานี การ์ดสำรวจ 2 ใบ ตอบถูก 7 ข้อ สแกน 5 ป้าย เทียบราคาผู้ใหญ่
        </div>
      </div>
    </Card>
  );
}

/** species of a season (the "การ์ดลับ" set) for the scan cap shown: +scan per species */
const SPECIES = 25;
const STATIONS = 10;

function GpSourcesTable({ gp, onChange }: { gp: GpSources; onChange: (g: GpSources) => void }) {
  const set = (k: string) => (n: number | null) => onChange({ ...gp, [k]: n ?? NaN });
  const capNum = (k: string, unit: string) => (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <NumField label={`เพดาน ${k}`} value={gp[k]} onChange={set(k)} style={{ width: 70 }} />
      {unit}
    </span>
  );
  const rows: [key: string, label: string, cap: ReactNode, prefix?: string][] = [
    ['checkin', 'เช็กอินสถานี (สแกนครั้งแรก)', `${fmt(gp.checkin * STATIONS)} / รอบ`],
    ['play_divisor', `ผลเกม = ATK ÷ ${fmt(gp.play_divisor)} (ใช้ผลดีที่สุด)`, 'เพิ่มเฉพาะส่วนต่าง', '÷'],
    ['explore_divisor', `การ์ดสำรวจ = ATK ÷ ${fmt(gp.explore_divisor)}`, capNum('explore_cap', '/ ใบ'), '÷'],
    ['quiz', 'ตอบคำถามหลังการ์ดถูก', fmt(gp.quiz * STATIONS)],
    ['scan', 'สแกนป้ายพืช', fmt(gp.scan * SPECIES)],
    ['complete_bonus', `โบนัสครบ ${STATIONS} สถานี`, fmt(gp.complete_bonus)],
    ['set_bonus', `สะสมครบ ${SPECIES} ชนิด (การ์ดลับ)`, fmt(gp.set_bonus)],
    ['perfect_bonus', 'ได้ขั้น 10 ครบทุกสถานี', fmt(gp.perfect_bonus)],
    ['duel_win', 'ชนะการดวล (ไม่นับบอท)', capNum('duel_daily_cap', '/ วัน')],
    ['review', 'ตอบแบบรีวิวหลังเล่นจบ', '1 ครั้ง / รอบ'],
  ];
  return (
    <TableWrap label="ที่มาของ GP" minWidth={360} maxHeight="none">
      <thead>
        <tr>
          <Th>รายการ</Th>
          <Th>GP</Th>
          <Th>เพดาน</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([k, label, cap, prefix]) => (
          <tr key={k}>
            <td style={tdStyle()}>{label}</td>
            <td style={{ ...tdStyle(), padding: '6px 12px' }}>
              <NumField label={`GP ${label}`} value={gp[k]} prefix={prefix} onChange={set(k)} />
            </td>
            <td style={{ ...tdStyle(), padding: '6px 12px', color: C.muted }}>{cap}</td>
          </tr>
        ))}
      </tbody>
    </TableWrap>
  );
}

const MODES: Mode[] = ['easy', 'medium', 'hard'];
const atkCell: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 80,
  height: 36,
};

function AtkEditor({ atk, edit, onChange }: { atk: AtkTable; edit: boolean; onChange: (a: AtkTable) => void }) {
  const falling = MODES.filter((m) => atk[m].some((x, i) => i > 0 && x < atk[m][i - 1]));
  return (
    <>
      <TableWrap label="ตาราง ATK ตามโหมดและขั้น" minWidth={640} maxHeight="none">
        <thead>
          <tr>
            <Th>โหมด \ ขั้น</Th>
            {atk.steps.map((s) => (
              <Th key={s} align="center">
                {s.replace('-', '–')}
              </Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {MODES.map((m) => (
            <tr key={m}>
              <td style={cellKey()}>{MODE_TH[m]}</td>
              {atk[m].map((x, i) => (
                <td
                  key={i}
                  style={{
                    ...tdStyle('center'),
                    padding: '6px 4px',
                    fontWeight: i === atk[m].length - 1 ? W.strong : undefined,
                  }}
                >
                  {edit ? (
                    <NumField
                      label={`ATK ${MODE_TH[m]} ขั้น ${atk.steps[i]}`}
                      value={x}
                      onChange={(n) => onChange({ ...atk, [m]: atk[m].map((y, j) => (j === i ? (n ?? NaN) : y)) })}
                      style={{ width: 80, textAlign: 'center' }}
                    />
                  ) : (
                    <span style={atkCell}>{fmt(x)}</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </TableWrap>
      <WarnSlot
        msg={falling.length ? `ATK ต้องไม่ลดลงเมื่อขั้นสูงขึ้น (${falling.map((m) => MODE_TH[m]).join(', ')})` : null}
        style={{ fontSize: T.sm }}
      />
    </>
  );
}

const STAFF_ALERT_FIELDS: (keyof AdminNumbers)[] = ['busy_players', 'camera_issue_pct', 'camera_issue_min_plays'];

function BackOffice({
  admin,
  pay,
  redeem,
  park,
  tester,
  onAdmin,
  onPay,
  onRedeem,
  onPark,
}: {
  admin: AdminNumbers | undefined;
  pay: PaymentNumbers | undefined;
  redeem: RedeemSettings | undefined;
  park: ParkHours | undefined;
  tester: boolean;
  onAdmin: (a: AdminNumbers) => void;
  onPay: (p: PaymentNumbers) => void;
  onRedeem: (r: RedeemSettings) => void;
  onPark: (h: ParkHours) => void;
}) {
  const adminRows: [keyof AdminNumbers, string][] = [
    ['busy_players', 'สถานีแน่น เมื่อมีผู้เล่นตั้งแต่ (คน)'],
    ['bar_max_players', 'แถบความหนาแน่นเต็มที่ (คน)'],
    ['camera_issue_pct', 'เตือนกล้องมีปัญหา เมื่อใช้เกมสำรองเกิน (%)'],
    ['camera_issue_min_plays', 'เตือนกล้องเมื่อเล่นวันนี้อย่างน้อย (ครั้ง)'],
    ['gp_adjust_max', 'ปรับ GP ด้วยมือได้ครั้งละไม่เกิน (GP)'],
  ];
  const shownRows = tester ? adminRows : adminRows.filter(([k]) => STAFF_ALERT_FIELDS.includes(k));
  const payRows: [keyof PaymentNumbers, string][] = [
    ['promptpay_qr_minutes', 'QR PromptPay หมดอายุ (นาที)'],
    ['card_pending_minutes', 'รอผลชำระบัตรนานสุด (นาที)'],
  ];
  return (
    <Card title={tester ? 'ค่าหลังบ้าน การชำระเงิน และการแลก' : 'การแจ้งเตือน'}>
      <div style={formGrid(260)}>
        {admin
          ? shownRows.map(([k, label]) => (
              <Field key={k} label={label}>
                <NumField
                  label={label}
                  value={admin[k]}
                  onChange={(n) => onAdmin({ ...admin, [k]: n ?? NaN })}
                  style={numBox}
                />
              </Field>
            ))
          : null}
        {pay
          ? payRows.map(([k, label]) => (
              <Field key={k} label={label}>
                <NumField
                  label={label}
                  value={pay[k]}
                  onChange={(n) => onPay({ ...pay, [k]: n ?? NaN })}
                  style={numBox}
                />
              </Field>
            ))
          : null}
        {redeem ? (
          <>
            <Field label="แลกส่วนลดทีละ (GP)">
              <NumField
                label="แลกส่วนลดทีละ (GP)"
                value={redeem.step_gp}
                onChange={(n) => onRedeem({ ...redeem, step_gp: n ?? NaN })}
                style={numBox}
              />
            </Field>
            <Field label="โค้ดแลกส่วนลดหมดอายุ (นาที)">
              <NumField
                label="โค้ดแลกส่วนลดหมดอายุ (นาที)"
                value={redeem.token_minutes}
                onChange={(n) => onRedeem({ ...redeem, token_minutes: n ?? NaN })}
                style={numBox}
              />
            </Field>
          </>
        ) : null}
      </div>
      {park ? <ParkHoursRow park={park} onChange={onPark} /> : null}
      <div style={note}>ทุกการเปลี่ยนลงประวัติด้านล่าง</div>
    </Card>
  );
}

/**
 * เวลาเปิดสวน (settings.park_hours). "เปิดสวน 24 ชั่วโมง" (always_open, default since migration 008) = no closing
 * check: buying works any time and runs / group codes last until midnight. Unticked = the open–close hours count
 * again (no purchase after close, runs end at close). The times stay saved either way.
 */
function ParkHoursRow({ park, onChange }: { park: ParkHours; onChange: (h: ParkHours) => void }) {
  const allDay = park.always_open ?? false;
  const time = (label: string, k: 'open' | 'close') => (
    <Field label={label}>
      <input
        type="time"
        aria-label={label}
        value={park[k]}
        disabled={allDay}
        onChange={(e) => onChange({ ...park, [k]: e.target.value })}
        style={{
          ...inputStyle,
          ...NUM,
          width: 140,
          opacity: allDay ? 0.5 : 1,
          cursor: allDay ? 'not-allowed' : undefined,
        }}
      />
    </Field>
  );
  const bad = !allDay && !(park.open < park.close);
  return (
    <div
      style={{
        paddingTop: 14,
        borderTop: `1px solid ${C.rowLine}`,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'flex-end',
        gap: '10px 24px',
      }}
    >
      <h3 style={{ ...h3, flexBasis: '100%' }}>เวลาเปิดสวน</h3>
      <label style={{ ...checkRow, flexBasis: '100%' }}>
        <input
          type="checkbox"
          checked={allDay}
          onChange={(e) => onChange({ ...park, always_open: e.target.checked })}
          style={check}
        />
        เปิดสวน 24 ชั่วโมง (ไม่ตรวจเวลาปิด)
      </label>
      {time('เปิด', 'open')}
      {time('ปิด', 'close')}
      <span style={{ ...note, flexBasis: '100%', minHeight: 42 }}>
        {allDay
          ? 'เริ่มรอบได้ทุกเวลา รอบเล่นและรหัสกลุ่มหมดอายุเที่ยงคืน (เวลาไทย) เอาติ๊กออกเพื่อกลับไปใช้เวลาเปิด–ปิด'
          : 'หลังเวลาปิดเริ่มรอบใหม่ไม่ได้ รอบเล่นและรหัสกลุ่มหมดอายุเมื่อสวนปิด'}
      </span>
      <WarnSlot msg={bad ? 'เวลาเปิดต้องก่อนเวลาปิด' : null} style={{ flexBasis: '100%' }} />
    </div>
  );
}
