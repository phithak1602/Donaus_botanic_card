// AdminSettings (/admin/settings, admin only) · design: handoff/design/screens/AdminSettings.dc.html (docs/02, docs/08).
// Every business number of the game lives in `settings` (prices, languages, GP rate and sources, rank prizes, ATK table,
// mini-game difficulty, back-office thresholds). Edits stay on this page until "เผยแพร่การเปลี่ยนแปลง": one PUT
// /admin/settings with every changed key (all or nothing, history + audit, server cache reloaded) + a PATCH per changed
// reward item. New runs use the new values. Below the design: back-office numbers, legal documents + receipt issuer
// (Legal.tsx) and the change history.
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import {
  expectedRunGp,
  type AdminRewardPatch,
  type AdminRewardRow,
  type AtkTable,
  type DifficultyParams,
  type GameId,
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
import { useAdminSettings, useReviewBadge, useSaveSettings } from '@/api/adminFinance';
import { useAdminRewards, usePatchReward } from '@/api/adminShops';
import { isApiError } from '@/api/client';
import { AdminShell, ErrorLine, useSessionExpired } from '../_shared/AdminShell';
import { ConfirmDialog } from '../_shared/Dialog';
import { Toast, useToast } from '../_shared/Toast';
import { C, HEAD, btnOutline, errorText, field } from '../_shared/ui';
import { fmt, money } from '../AdminFinance/format';
import { DifficultyDialog, DifficultyTable, MODE_TH } from './Difficulty';
import { BOARD_TH, PrizeDialog, RewardDialog, type Prize } from './Dialogs';
import { KEY_TH, SettingsHistory } from './History';
import { LegalReceiptSection } from './Legal';
import { NumField, Section, addBtn, bigBox, bodyRow, cellBox, check, linkBtn, note, panel, rowLabel, select, th, theadRow, h2 } from './fields';

export default function AdminSettings() {
  const badge = useReviewBadge();
  return (
    <AdminShell active="settings" role="admin" title="ตั้งค่าเกม" reviewCount={badge}>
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
  avg_step_min_plays: number;
  avg_step_days: number;
}
interface PaymentNumbers {
  promptpay_qr_minutes: number;
  card_pending_minutes: number;
}

/** key-order independent JSON (a value edited back to what it was is not a change) */
function canon(v: unknown): string {
  const sort = (x: unknown): unknown =>
    Array.isArray(x) ? x.map(sort) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, sort((x as Values)[k])])) : x;
  return JSON.stringify(sort(v) ?? null);
}
const hasNaN = (v: unknown) => JSON.stringify(v, (_k, x: unknown) => (typeof x === 'number' && !Number.isFinite(x) ? '\u0000NaN' : x)).includes('\u0000NaN');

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
const REWARD_FIELDS = ['cost_gp', 'stock', 'active'] as const;

function SettingsPage() {
  const q = useAdminSettings();
  useSessionExpired(q.error);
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
  const [diffGame, setDiffGame] = useState<GameId | null>(null);
  const [atkEdit, setAtkEdit] = useState(false);
  const [prizeAt, setPrizeAt] = useState<number | 'new' | null>(null);
  const [addReward, setAddReward] = useState(false);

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
    return q.isError ? <ErrorLine error={q.error} /> : <div style={{ color: C.muted }}>กำลังโหลด…</div>;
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
        await save.mutateAsync({ changes: Object.fromEntries(dirtyKeys.map((k) => [k, edits[k]])), note: noteText.trim() || undefined });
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
        await patchReward.mutateAsync({ id: r.id, patch: Object.fromEntries(REWARD_FIELDS.filter((f) => f in p).map((f) => [f, p[f]])) });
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
    else showToast('ok', 'เผยแพร่แล้ว · มีผลกับรอบที่ซื้อจากนี้');
  };

  const prices = v<Prices>('prices');
  const groups = v<GroupSizes | undefined>('group_sizes');
  const lang = v<Languages>('languages');
  const rate = v<GpRate>('gp_rate');
  const redeem = v<RedeemSettings>('redeem');
  const gp = v<GpSources>('gp_sources');
  const prizes = v<Prize[]>('rank_prizes') ?? [];
  const atk = v<AtkTable>('atk_table');
  const difficulty = v<Record<string, Record<Mode, DifficultyParams>>>('difficulty');
  const adminN = v<AdminNumbers | undefined>('admin');
  const payN = v<PaymentNumbers | undefined>('payment');
  const legal = v<LegalDocsSetting | undefined>('legal_docs');
  const receipt = v<ReceiptSetting | undefined>('receipt');
  const park = v<ParkHours | undefined>('park_hours');

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 26, lineHeight: '42px' }}>ตั้งค่าเกม</h1>
          <div style={{ fontSize: 14, lineHeight: '21px', color: C.muted }}>ค่าทั้งหมดในหน้านี้เป็นค่าจำลอง แก้แล้วมีผลกับรอบที่ซื้อหลังกดเผยแพร่</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {count ? (
            <button
              type="button"
              onClick={() => {
                setEdits({});
                setREdits({});
                setAtkEdit(false);
              }}
              style={{ ...btnOutline, height: 44 }}
            >
              ยกเลิกที่แก้
            </button>
          ) : null}
          <button
            type="button"
            onClick={openPublish}
            style={{ height: 44, padding: '0 18px', borderRadius: 10, border: 'none', background: C.green, fontFamily: HEAD, fontWeight: 600, fontSize: 15, color: '#FFFFFF' }}
          >
            เผยแพร่การเปลี่ยนแปลง{count ? ` (${count})` : ''}
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20 }}>
        <PricesCard prices={prices} groups={groups} onChange={(p) => put('prices', p)} />
        <LanguagesCard lang={lang} onChange={(l) => put('languages', l)} />
        <GpCard rate={rate} redeem={redeem} onRate={(r) => put('gp_rate', r)} onRedeem={(r) => put('redeem', r)} estimate={estimate(atk, gp, rate, prices)} />
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
        <Section title="ที่มาของ GP" labelId="set-gp" style={{ flex: '1 1 420px', minWidth: 0 }}>
          <GpSourcesTable gp={gp} onChange={(g) => put('gp_sources', g)} />
        </Section>
        <Section
          title="ของรางวัลแลกด้วย GP"
          labelId="set-rewards"
          style={{ flex: '1 1 420px', minWidth: 0 }}
          right={
            <button type="button" onClick={() => setAddReward(true)} style={addBtn}>
              + เพิ่มของ
            </button>
          }
        >
          {rewardsQ.isError ? <ErrorLine error={rewardsQ.error} /> : null}
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14.5, lineHeight: '23px' }}>
            <thead>
              <tr style={theadRow}>
                <th style={th}>ของรางวัล</th>
                <th style={th}>GP</th>
                <th style={th}>คงเหลือ</th>
                <th style={th}>เปิดแลก</th>
              </tr>
            </thead>
            <tbody>
              {rewards.map((r) => (
                <tr key={r.id} style={{ ...bodyRow, background: rewardChanged(r) ? '#FBF7EC' : undefined }}>
                  <td style={{ padding: '8px 6px' }}>{r.name_th}</td>
                  <td>
                    <NumField label={`GP ${r.name_th}`} value={rv(r, 'cost_gp')} onChange={(n) => putReward(r.id, { cost_gp: n ?? NaN })} />
                  </td>
                  <td>
                    <NumField label={`คงเหลือ ${r.name_th}`} nullable value={rv(r, 'stock')} onChange={(n) => putReward(r.id, { stock: n })} style={{ width: 70 }} />
                  </td>
                  <td>
                    <input type="checkbox" aria-label={`เปิดแลก ${r.name_th}`} checked={rv(r, 'active')} onChange={(e) => putReward(r.id, { active: e.target.checked })} style={check} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>

      <Section
        title="รางวัลอันดับ (กระดานคะแนน)"
        labelId="set-prizes"
        right={
          <button type="button" onClick={() => setPrizeAt('new')} style={addBtn}>
            + เพิ่มรางวัล
          </button>
        }
      >
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', minWidth: 640, borderCollapse: 'collapse', fontSize: 14.5, lineHeight: '23px' }}>
            <colgroup>
              {['16.9%', '13.4%', '14.6%', '39.5%', '15.6%'].map((w, i) => (
                <col key={i} style={{ width: w }} />
              ))}
            </colgroup>
            <thead>
              <tr style={theadRow}>
                <th style={th}>กระดาน</th>
                <th style={th}>อันดับ</th>
                <th style={th}>GP โบนัส</th>
                <th style={th}>ของรางวัล</th>
                <th style={th}>จำนวนคงเหลือ</th>
              </tr>
            </thead>
            <tbody>
              {prizes.map((p, i) => {
                const name = `${BOARD_TH[p.board] ?? p.board} อันดับ ${p.ranks.replace('-', '–')}`;
                const set = (patch: Partial<Prize>) => put('rank_prizes', prizes.map((x, j) => (j === i ? { ...x, ...patch } : x)));
                return (
                  <tr key={i} style={bodyRow}>
                    <td style={{ padding: '9px 6px', fontWeight: 600 }}>{BOARD_TH[p.board] ?? p.board}</td>
                    <td>อันดับ {p.ranks.replace('-', '–')}</td>
                    <td>
                      <NumField label={`GP โบนัส ${name}`} value={p.gp} onChange={(n) => set({ gp: n ?? NaN })} style={{ width: 80 }} />
                    </td>
                    <td>
                      <input
                        aria-label={`ของรางวัล ${name}`}
                        value={p.item ?? ''}
                        placeholder="—"
                        maxLength={120}
                        onChange={(e) => {
                          const item = e.target.value;
                          const { item: _old, ...rest } = p;
                          put('rank_prizes', prizes.map((x, j) => (j === i ? (item ? { ...rest, item } : rest) : x)));
                        }}
                        style={{ ...cellBox, width: 220 }}
                      />
                    </td>
                    <td>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span>{p.stock == null ? '—' : fmt(p.stock)}</span>
                        <span style={{ display: 'flex', gap: 12 }}>
                          <button type="button" onClick={() => setPrizeAt(i)} aria-label={`แก้ ${name}`} style={{ ...linkBtn, fontSize: 13, color: C.muted }}>
                            แก้ไข
                          </button>
                          <button
                            type="button"
                            onClick={() => put('rank_prizes', prizes.filter((_x, j) => j !== i))}
                            aria-label={`ลบ ${name}`}
                            style={{ ...linkBtn, fontSize: 13, color: C.danger }}
                          >
                            ลบ
                          </button>
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {prizes.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: '12px 6px', color: C.muted }}>
                    ยังไม่มีรางวัลอันดับ
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        title="ตาราง ATK ตามโหมดและขั้น"
        labelId="set-atk"
        right={
          <button type="button" onClick={() => setAtkEdit((e) => !e)} aria-pressed={atkEdit} style={{ ...linkBtn, fontSize: 13.5 }}>
            {atkEdit ? 'เสร็จ' : 'แก้ไขตาราง'}
          </button>
        }
      >
        <AtkEditor atk={atk} edit={atkEdit} onChange={(a) => put('atk_table', a)} />
      </Section>

      <Section
        title="ค่าความยากของมินิเกม"
        labelId="set-diff"
        right={<span style={{ fontSize: 13.5, color: C.danger, fontWeight: 600 }}>ร่างแรก · ต้องปรับหลังทดสอบเล่น</span>}
      >
        <DifficultyTable
          table={difficulty}
          stats={q.data?.difficulty_stats ?? {}}
          onEdit={setDiffGame}
          minPlays={adminN?.avg_step_min_plays ?? 20}
          days={adminN?.avg_step_days ?? 30}
        />
      </Section>

      <BackOffice
        admin={adminN}
        pay={payN}
        redeem={redeem}
        park={park}
        onAdmin={(a) => put('admin', a)}
        onPay={(p) => put('payment', p)}
        onRedeem={(r) => put('redeem', r)}
        onPark={(h) => put('park_hours', h)}
      />

      <LegalReceiptSection legal={legal} receipt={receipt} onLegal={(l) => put('legal_docs', l)} onReceipt={(r) => put('receipt', r)} />

      <SettingsHistory />

      <ConfirmDialog
        open={confirm}
        title="เผยแพร่การเปลี่ยนแปลง"
        body={
          <>
            <div>เปลี่ยน {count} รายการ · มีผลกับรอบที่ซื้อจากนี้ (รอบที่เล่นอยู่ใช้ค่าเดิม)</div>
            <ul style={{ margin: '6px 0', paddingLeft: 20 }}>
              {dirtyKeys.map((k) => (
                <li key={k}>{KEY_TH[k] ?? k}</li>
              ))}
              {dirtyRewards.map((r) => (
                <li key={`r${r.id}`}>ของรางวัล: {r.name_th}</li>
              ))}
            </ul>
            <textarea
              aria-label="บันทึกเหตุผล (ถ้ามี)"
              placeholder="บันทึกเหตุผล (ถ้ามี) เช่น ปรับราคาตามประกาศ"
              value={noteText}
              maxLength={255}
              onChange={(e) => setNoteText(e.target.value)}
              style={{ ...field, height: 64, padding: '10px 12px', resize: 'vertical' }}
            />
          </>
        }
        confirmLabel="เผยแพร่"
        busy={busy}
        error={
          problem ? (
            <div role="alert" style={{ color: C.danger, fontSize: 14 }}>
              {problem}
            </div>
          ) : null
        }
        onConfirm={() => void publish()}
        onClose={() => !busy && setConfirm(false)}
      />
      <DifficultyDialog
        game={diffGame}
        levels={diffGame ? difficulty[diffGame] : undefined}
        onClose={() => setDiffGame(null)}
        onApply={(next) => diffGame && put('difficulty', { ...difficulty, [diffGame]: next })}
      />
      <PrizeDialog
        open={prizeAt != null}
        prize={typeof prizeAt === 'number' ? (prizes[prizeAt] ?? null) : null}
        onClose={() => setPrizeAt(null)}
        onSave={(p) => put('rank_prizes', typeof prizeAt === 'number' ? prizes.map((x, j) => (j === prizeAt ? p : x)) : [...prizes, p])}
      />
      <RewardDialog open={addReward} onClose={() => setAddReward(false)} onDone={(n) => showToast('ok', `เพิ่ม "${n}" แล้ว (ยังปิดแลก)`)} />
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}

// ── top cards ──

const card: CSSProperties = { ...panel, display: 'flex', flexDirection: 'column', gap: 10 };

function PricesCard({ prices, groups, onChange }: { prices: Prices; groups: GroupSizes | undefined; onChange: (p: Prices) => void }) {
  const rows: [keyof Prices, string][] = [
    ['solo_adult', 'คนเดียว · ผู้ใหญ่'],
    ['solo_child', 'คนเดียว · เด็ก'],
    ['team', 'ทีม'],
    ['school', 'โรงเรียน'],
  ];
  return (
    <section aria-labelledby="set-prices" style={card}>
      <h2 id="set-prices" style={h2}>
        ราคาต่อคน (บาท)
      </h2>
      {rows.map(([k, label]) => (
        <label key={k} style={rowLabel}>
          {label}
          <NumField label={`ราคา ${label}`} value={prices[k]} onChange={(n) => onChange({ ...prices, [k]: n ?? NaN })} style={bigBox} />
        </label>
      ))}
      {groups ? (
        <div style={{ ...note, lineHeight: '20px' }}>
          ทีม {groups.team.min}–{groups.team.max ?? 'ไม่จำกัด'} คน · โรงเรียนขั้นต่ำ {groups.school.min} คน · เด็กต่ำกว่า 15 ปี
        </div>
      ) : null}
    </section>
  );
}

function LanguagesCard({ lang, onChange }: { lang: Languages; onChange: (l: Languages) => void }) {
  const toggle = (l: Lang, on: boolean) => {
    const enabled = on ? [...lang.enabled, l] : lang.enabled.filter((x) => x !== l);
    const ok = (x: Lang) => (enabled.includes(x) ? x : 'th');
    onChange({ ...lang, enabled: (['th', 'en', 'zh'] as Lang[]).filter((x) => enabled.includes(x)), default: ok(lang.default), fallback: ok(lang.fallback) });
  };
  return (
    <section aria-labelledby="set-lang" style={card}>
      <h2 id="set-lang" style={h2}>
        ภาษา
      </h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 14.5 }}>
        {(['th', 'en', 'zh'] as Lang[]).map((l) => (
          <label key={l} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="checkbox" checked={l === 'th' || lang.enabled.includes(l)} disabled={l === 'th'} onChange={(e) => toggle(l, e.target.checked)} style={check} />
            {l === 'zh' ? <span lang="zh-Hans">中文（简体）</span> : LANG_TH[l]}
          </label>
        ))}
      </div>
      <label style={rowLabel}>
        ภาษาเริ่มต้น
        <select
          value={lang.auto_detect ? 'auto' : lang.default}
          onChange={(e) => onChange(e.target.value === 'auto' ? { ...lang, auto_detect: true } : { ...lang, auto_detect: false, default: e.target.value as Lang })}
          style={select}
        >
          <option value="auto">ตามภาษาเครื่อง</option>
          {lang.enabled.map((l) => (
            <option key={l} value={l}>
              {LANG_TH[l]}
            </option>
          ))}
        </select>
      </label>
      <label style={rowLabel}>
        ภาษาสำรองเมื่อยังไม่แปล
        <select value={lang.fallback} onChange={(e) => onChange({ ...lang, fallback: e.target.value as Lang })} style={select}>
          {(['en', 'th', 'zh'] as Lang[]).filter((l) => lang.enabled.includes(l)).map((l) => (
            <option key={l} value={l}>
              {LANG_TH[l]}
            </option>
          ))}
        </select>
      </label>
      <div style={note}>ภาษาไทยปิดไม่ได้ · ผู้เล่นเปลี่ยนภาษาเองได้ที่หน้าแรกและหน้าตั้งค่า</div>
    </section>
  );
}

/** GDD v0.3 §6 "เล่นทั่วไป": step 7 everywhere, 2 explorer cards, 7 quiz answers right, 5 signs scanned, all 10 stations */
function estimate(atk: AtkTable, gp: GpSources, rate: GpRate, prices: Prices): string | null {
  const run = (mode: Mode) =>
    expectedRunGp(
      { mode, step: 7, stations: 10, explorerCards: 2, explorerStep: 7, quizCorrect: 7, signsScanned: 5, allTen: true, setBonus: false },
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
    <section aria-labelledby="set-gprate" style={card}>
      <h2 id="set-gprate" style={h2}>
        แต้ม GP และส่วนลด
      </h2>
      <label style={rowLabel}>
        มูลค่า {fmt(rate.gp)} GP (บาท)
        <NumField label={`มูลค่า ${rate.gp} GP เป็นบาท`} value={rate.baht} onChange={(n) => onRate({ ...rate, baht: n ?? NaN })} style={bigBox} />
      </label>
      <label style={rowLabel}>
        แลกขั้นต่ำ (GP)
        <NumField label="แลกขั้นต่ำ (GP)" value={redeem.min_gp} onChange={(n) => onRedeem({ ...redeem, min_gp: n ?? NaN })} style={bigBox} />
      </label>
      <label style={rowLabel}>
        ส่วนลดสูงสุดต่อบิล (%)
        <NumField label="ส่วนลดสูงสุดต่อบิล (%)" value={redeem.max_bill_pct} onChange={(n) => onRedeem({ ...redeem, max_bill_pct: n ?? NaN })} style={bigBox} />
      </label>
      <div
        title="ประมาณจากการเล่นทั่วไป (ขั้น 7 ทุกสถานี การ์ดสำรวจ 2 ใบ ตอบถูก 7 ข้อ สแกน 5 ป้าย) เทียบราคาผู้ใหญ่ · GDD v0.3 ข้อ 6"
        style={{ background: '#F6EDCF', borderRadius: 10, padding: '10px 12px', fontSize: 13.5, lineHeight: 1.5 }}
      >
        {text ?? 'ใส่ตัวเลขให้ครบเพื่อดูค่าประมาณ'}
      </div>
    </section>
  );
}

// ── GP sources ──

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
  ];
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14.5, lineHeight: '23px' }}>
      <thead>
        <tr style={theadRow}>
          <th style={th}>รายการ</th>
          <th style={th}>GP</th>
          <th style={th}>เพดาน</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([k, label, cap, prefix]) => (
          <tr key={k} style={bodyRow}>
            <td style={{ padding: '8px 6px' }}>{label}</td>
            <td>
              <NumField label={`GP ${label}`} value={gp[k]} prefix={prefix} onChange={set(k)} />
            </td>
            <td style={{ color: C.muted }}>{cap}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ── ATK ──

const MODES: Mode[] = ['easy', 'medium', 'hard'];

function AtkEditor({ atk, edit, onChange }: { atk: AtkTable; edit: boolean; onChange: (a: AtkTable) => void }) {
  const falling = MODES.filter((m) => atk[m].some((x, i) => i > 0 && x < atk[m][i - 1]));
  return (
    <>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', minWidth: 640, borderCollapse: 'collapse', fontSize: 14.5, lineHeight: '23px', textAlign: 'center' }}>
          <thead>
            <tr style={theadRow}>
              <th style={th}>โหมด \ ขั้น</th>
              {atk.steps.map((s) => (
                <th key={s} style={{ fontWeight: 500 }}>
                  {s.replace('-', '–')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MODES.map((m) => (
              <tr key={m} style={bodyRow}>
                <td style={{ textAlign: 'left', padding: '10px 6px', fontFamily: HEAD, fontWeight: 600 }}>{MODE_TH[m]}</td>
                {atk[m].map((x, i) => (
                  <td key={i} style={{ fontWeight: i === atk[m].length - 1 ? 700 : undefined }}>
                    {edit ? (
                      <NumField
                        label={`ATK ${MODE_TH[m]} ขั้น ${atk.steps[i]}`}
                        value={x}
                        onChange={(n) => onChange({ ...atk, [m]: atk[m].map((y, j) => (j === i ? (n ?? NaN) : y)) })}
                        style={{ width: 80, textAlign: 'center' }}
                      />
                    ) : (
                      fmt(x)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {falling.length ? (
        <div role="alert" style={{ marginTop: 8, fontSize: 14, color: C.danger }}>
          ATK ต้องไม่ลดลงเมื่อขั้นสูงขึ้น ({falling.map((m) => MODE_TH[m]).join(', ')})
        </div>
      ) : null}
    </>
  );
}

// ── below the design: back-office numbers ──

function BackOffice({
  admin,
  pay,
  redeem,
  park,
  onAdmin,
  onPay,
  onRedeem,
  onPark,
}: {
  admin: AdminNumbers | undefined;
  pay: PaymentNumbers | undefined;
  redeem: RedeemSettings;
  park: ParkHours | undefined;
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
    ['avg_step_min_plays', 'ขั้นเฉลี่ย: ต้องมีผลเล่นอย่างน้อย (ครั้ง)'],
    ['avg_step_days', 'ขั้นเฉลี่ย: นับย้อนหลัง (วัน)'],
  ];
  const payRows: [keyof PaymentNumbers, string][] = [
    ['promptpay_qr_minutes', 'QR PromptPay หมดอายุ (นาที)'],
    ['card_pending_minutes', 'รอผลชำระบัตรนานสุด (นาที)'],
  ];
  return (
    <Section title="ค่าหลังบ้าน การชำระเงิน และการแลก" labelId="set-backoffice">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '10px 32px' }}>
        {admin
          ? adminRows.map(([k, label]) => (
              <label key={k} style={rowLabel}>
                {label}
                <NumField label={label} value={admin[k]} onChange={(n) => onAdmin({ ...admin, [k]: n ?? NaN })} style={bigBox} />
              </label>
            ))
          : null}
        {pay
          ? payRows.map(([k, label]) => (
              <label key={k} style={rowLabel}>
                {label}
                <NumField label={label} value={pay[k]} onChange={(n) => onPay({ ...pay, [k]: n ?? NaN })} style={bigBox} />
              </label>
            ))
          : null}
        <label style={rowLabel}>
          แลกส่วนลดทีละ (GP)
          <NumField label="แลกส่วนลดทีละ (GP)" value={redeem.step_gp} onChange={(n) => onRedeem({ ...redeem, step_gp: n ?? NaN })} style={bigBox} />
        </label>
        <label style={rowLabel}>
          โค้ดแลกส่วนลดหมดอายุ (นาที)
          <NumField label="โค้ดแลกส่วนลดหมดอายุ (นาที)" value={redeem.token_minutes} onChange={(n) => onRedeem({ ...redeem, token_minutes: n ?? NaN })} style={bigBox} />
        </label>
      </div>
      {park ? <ParkHoursRow park={park} onChange={onPark} /> : null}
      <div style={{ ...note, marginTop: 10 }}>ค่าอื่น (ขนาดกลุ่ม การดวล ฯลฯ) แก้ผ่าน API ของผู้ดูแลระบบ · ทุกการเปลี่ยนลงประวัติด้านล่าง</div>
    </Section>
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
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14.5, color: allDay ? C.muted : C.ink }}>
      {label}
      <input
        type="time"
        aria-label={label}
        value={park[k]}
        disabled={allDay}
        onChange={(e) => onChange({ ...park, [k]: e.target.value })}
        style={{ ...bigBox, width: 120, textAlign: 'left' }}
      />
    </label>
  );
  const bad = !allDay && !(park.open < park.close);
  return (
    <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.line}`, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px 24px' }}>
      <span style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 15 }}>เวลาเปิดสวน</span>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14.5 }}>
        <input type="checkbox" checked={allDay} onChange={(e) => onChange({ ...park, always_open: e.target.checked })} style={check} />
        เปิดสวน 24 ชั่วโมง (ไม่ตรวจเวลาปิด)
      </label>
      {time('เปิด', 'open')}
      {time('ปิด', 'close')}
      <span style={{ ...note, flexBasis: '100%' }}>
        {allDay
          ? 'ซื้อรอบได้ทุกเวลา รอบเล่นและรหัสกลุ่มหมดอายุเที่ยงคืน (เวลาไทย) · เอาติ๊กออกเพื่อกลับไปใช้เวลาเปิด–ปิด'
          : 'หลังเวลาปิดซื้อรอบไม่ได้ รอบเล่นและรหัสกลุ่มหมดอายุเมื่อสวนปิด'}
      </span>
      {bad ? <span role="alert" style={{ flexBasis: '100%', fontSize: 13, fontWeight: 600, color: C.danger }}>เวลาเปิดต้องก่อนเวลาปิด</span> : null}
    </div>
  );
}
