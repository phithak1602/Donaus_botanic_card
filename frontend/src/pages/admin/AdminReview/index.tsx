// AdminReview (/admin/review) · design: handoff/design/screens/AdminReview.dc.html (docs/02, docs/08, 04 §6 §10).
// Two queues in tabs: held scores (flagged plays: ยืนยันคะแนน / ตัดคะแนน) and reported names (ชื่อนี้ใช้ได้ /
// เปลี่ยนเป็นชื่อสุ่ม). Void and replace ask first (what happens + an optional reviewer note). A decided row stays
// in the list marked "✓ … แล้ว" like the design until the next load. "ประวัติ" in the footer opens the decided
// items (who and when). The tab counts and the menu badge come from the server.
import { useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { zonedDate, type AdminReviewName, type AdminReviewPlay, type GameId, type ReviewListStatus } from '@bcq/shared';
import { useAdminReviewCounts, useDecideName, useDecidePlay, useReviewNames, useReviewPlays } from '@/api/adminReview';
import { useStaffMe } from '@/api/walk';
import { AdminShell, ErrorLine, useSessionExpired } from '../_shared/AdminShell';
import { ConfirmDialog } from '../_shared/Dialog';
import { Toast, useToast } from '../_shared/Toast';
import { C, GAME_TH, HEAD, btnOutline, errorText, field, thaiDate } from '../_shared/ui';

type Tab = 'score' | 'name';

const T = {
  score: {
    label: 'คะแนนผิดปกติ',
    cols: ['ผู้เล่น', 'สถานี', 'คะแนน', 'สิ่งที่ระบบพบ', 'เวลา'],
    ok: 'ยืนยันคะแนน',
    no: 'ตัดคะแนน',
    hint: 'คะแนนที่พักไว้จะยังไม่ขึ้นกระดานจนกว่าจะตรวจ',
  },
  name: {
    label: 'ชื่อถูกรายงาน',
    cols: ['ชื่อเล่น', 'รายงานโดย', 'จำนวนรายงาน', 'เหตุผล', 'เวลา'],
    ok: 'ชื่อนี้ใช้ได้',
    no: 'เปลี่ยนเป็นชื่อสุ่ม',
    hint: 'ชื่อที่ถูกรายงานจะซ่อนจากกระดานระหว่างตรวจ',
  },
} as const;

const ZONE = 'Asia/Bangkok';
const fmt = (n: number) => n.toLocaleString('en-US');

// line heights reproduce the design's box sizes (its screenshot used the system fallback fonts)
const th: CSSProperties = { fontWeight: 500, padding: '8px 6px', lineHeight: '21px' };
const td: CSSProperties = { padding: '10px 6px', lineHeight: '21px' };
const actBtn: CSSProperties = {
  height: 38,
  padding: '0 14px',
  borderRadius: 10,
  fontFamily: HEAD,
  fontWeight: 600,
  fontSize: 14,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};
const okBtn: CSSProperties = { ...actBtn, border: 'none', background: C.ink, color: C.cream };
const noBtn: CSSProperties = { ...actBtn, border: `1.5px solid ${C.issue}`, background: '#FFFFFF', color: C.danger };
const doneText: CSSProperties = { fontFamily: HEAD, fontWeight: 600, fontSize: 13, color: C.muted };

export default function AdminReview() {
  const me = useStaffMe();
  const counts = useAdminReviewCounts(!!me.data);
  const total = counts.data ? counts.data.plays + counts.data.names : undefined;
  return (
    <AdminShell active="review" title="ตรวจสอบ" reviewCount={total}>
      <Review />
    </AdminShell>
  );
}

// ── texts ──────────────────────────────────────────────────────────────────────────────────

const secs = (ms: number) => {
  const s = ms / 1000;
  return s < 10 ? String(Math.round(s * 10) / 10) : String(Math.round(s));
};

/** "สิ่งที่ระบบพบ": the plausibility flags (shared plausibilityFlags) in words, with the numbers that tripped them. */
function flagText(p: AdminReviewPlay): string {
  const out = p.flags.map((f) => {
    if (f === 'too_fast') return `จบใน ${secs(p.duration_ms)} วิ`;
    if (f === 'too_long') return `เล่นนาน ${Math.max(1, Math.round(p.duration_ms / 60_000))} นาที`;
    if (f === 'tap_rate') {
      const n = p.digest.maxTapsPerSecond ?? p.digest.max_taps_per_second;
      return n ? `แตะ ${Math.round(n)} ครั้ง/วิ` : 'แตะถี่ผิดปกติ';
    }
    if (f === 'over_max') {
      const m = p.theoretical_max;
      if (!m) return 'คะแนนเกินเพดาน';
      const r = p.raw_score / m;
      return r >= 2 ? `สูงกว่าเพดาน ${Math.floor(r)} เท่า` : `คะแนนเกินเพดาน (${fmt(p.raw_score)}/${fmt(m)})`;
    }
    return f;
  });
  return out.join(' · ') || 'ผิดปกติ';
}

const stationText = (p: AdminReviewPlay) => {
  const game = GAME_TH[p.game_type as GameId] ?? p.game_type;
  if (p.station_id != null) return `${p.station_id} · ${game}`;
  return `แว่นขยาย${p.spot?.code ? ` ${p.spot.code}` : ''} · ${game}`;
};

const when = (date: string, time: string, today: string) =>
  date === today ? time : `${thaiDate(date, false)} ${time}`;

const reviewedAt = (iso: string) => {
  const d = new Date(iso);
  const t = new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
  return `${thaiDate(zonedDate(d, ZONE), false)} ${t}`;
};

function playTitle(p: AdminReviewPlay) {
  const parts = [
    `ขั้น ${p.step}`,
    p.atk != null ? `ATK ${fmt(p.atk)}` : null,
    `${fmt(p.gp_awarded)} GP`,
    `เล่น ${secs(p.duration_ms)} วิ${p.limit_seconds ? ` (เวลาเกม ${p.limit_seconds} วิ)` : ''}`,
    `คะแนนดิบ ${fmt(p.raw_score)}${p.theoretical_max != null ? `/${fmt(p.theoretical_max)}` : ''}`,
    p.is_fallback ? 'เกมสำรอง' : null,
    p.run.group ? `${p.run.group.kind === 'school' ? 'โรงเรียน' : 'ทีม'} ${p.run.group.name}` : null,
    p.player.age_group === 'under15' ? 'อายุต่ำกว่า 15 ปี' : null,
  ];
  return parts.filter(Boolean).join(' · ');
}

// ── page ───────────────────────────────────────────────────────────────────────────────────

type Ask = { kind: 'void'; play: AdminReviewPlay } | { kind: 'replace'; name: AdminReviewName } | null;

interface Row {
  key: string;
  cells: [string, string, string, string, string];
  title?: string;
  /** null = waiting; else the decided label */
  done: string | null;
  doneBy?: string;
  onOk?: () => void;
  onNo?: () => void;
}

function Review() {
  const me = useStaffMe();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'name' ? 'name' : 'score';
  const history = params.get('view') === 'done';
  const pageNo = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
  const show = (next: { tab?: Tab; history?: boolean; page?: number }) => {
    const t = next.tab ?? tab;
    const h = next.history ?? history;
    const p = next.page ?? 1;
    const out: Record<string, string> = {};
    if (t === 'name') out.tab = 'name';
    if (h) out.view = 'done';
    if (p > 1) out.page = String(p);
    setParams(out, { replace: true });
  };
  const setPageNo = (p: number) => show({ page: p });
  const status: ReviewListStatus = history ? 'done' : 'pending';
  const counts = useAdminReviewCounts();
  const plays = useReviewPlays(status, pageNo, tab === 'score');
  const names = useReviewNames(status, pageNo, tab === 'name');
  const list = tab === 'score' ? plays : names;
  useSessionExpired(list.error ?? counts.error);
  const decidePlay = useDecidePlay();
  const decideName = useDecideName();
  /** names decided in this view: "user:12" → label */
  const [nameDone, setNameDone] = useState<Record<string, string>>({});
  const [ask, setAsk] = useState<Ask>(null);
  const [note, setNote] = useState('');
  const [toast, showToast, clearToast] = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const cur = T[tab];
  const today = zonedDate(new Date(), ZONE);
  const n = counts.data ?? list.data?.counts;

  function pick(k: Tab) {
    show({ tab: k });
  }

  async function onPlay(p: AdminReviewPlay, decision: 'ok' | 'void', reviewerNote?: string) {
    setBusy(`p${p.id}`);
    try {
      const r = await decidePlay.mutateAsync({ id: p.id, body: { decision, note: reviewerNote?.trim() || null } });
      setAsk(null);
      if (decision === 'ok') showToast('ok', `ยืนยันคะแนนของ ${p.player.nickname} แล้ว ขึ้นกระดานได้`);
      else {
        const gp = r.gp_reversed ? ` · คืน ${fmt(r.gp_reversed)} GP` : '';
        const left = r.gp_uncollected ? ` (เก็บคืนไม่ได้ ${fmt(r.gp_uncollected)} GP ยอดไม่พอ)` : '';
        showToast('ok', `ตัดคะแนนของ ${p.player.nickname} แล้ว คะแนนรอบเหลือ ${fmt(r.run_score)}${gp}${left}`);
      }
    } catch (e) {
      if (decision === 'ok' || !ask) showToast('err', `${p.player.nickname}: ${errorText(e)}`);
    } finally {
      setBusy(null);
    }
  }

  async function onName(x: AdminReviewName, decision: 'keep' | 'replace', reviewerNote?: string) {
    setBusy(`n${x.kind}${x.id}`);
    try {
      const r = await decideName.mutateAsync({
        kind: x.kind,
        id: x.id,
        body: { decision, note: reviewerNote?.trim() || null },
      });
      setAsk(null);
      setNameDone((d) => ({
        ...d,
        [`${x.kind}:${x.id}`]: decision === 'keep' ? `✓ ${T.name.ok}แล้ว` : `✓ ${T.name.no}แล้ว → ${r.name}`,
      }));
      showToast(
        'ok',
        decision === 'keep' ? `แสดงชื่อ ${x.name} บนกระดานอีกครั้งแล้ว` : `เปลี่ยนชื่อ ${x.name} เป็น ${r.name} แล้ว`,
      );
    } catch (e) {
      if (decision === 'keep' || !ask) showToast('err', `${x.name}: ${errorText(e)}`);
    } finally {
      setBusy(null);
    }
  }

  const rows: Row[] =
    tab === 'score'
      ? (plays.data?.items ?? []).map((p) => ({
          key: `p${p.id}`,
          cells: [
            p.player.nickname,
            stationText(p),
            fmt(p.run.run_score),
            flagText(p),
            when(p.created_date, p.created_time, today),
          ],
          title: playTitle(p),
          done: p.status === 'pending' ? null : `✓ ${p.status === 'confirmed' ? T.score.ok : T.score.no}แล้ว`,
          doneBy: p.reviewed
            ? `${p.reviewed.by ?? '—'} · ${reviewedAt(p.reviewed.at)}${p.reviewed.note ? ` · ${p.reviewed.note}` : ''}`
            : undefined,
          onOk: () => void onPlay(p, 'ok'),
          onNo: () => {
            setNote('');
            decidePlay.reset();
            setAsk({ kind: 'void', play: p });
          },
        }))
      : (names.data?.items ?? []).map((x) => {
          const kindTh = x.kind === 'group' ? (x.group_kind === 'school' ? ' (โรงเรียน)' : ' (ทีม)') : '';
          const local = nameDone[`${x.kind}:${x.id}`];
          const rv = x.reviewed;
          return {
            key: `n${x.kind}${x.id}${rv?.at ?? ''}`,
            cells: [
              `${rv?.old_name ?? x.name}${kindTh}`,
              `ผู้เล่น ${x.reporters} คน`,
              String(x.reports),
              x.reasons.join(', ') || 'ไม่ระบุเหตุผล',
              when(x.last_report_date, x.last_report_time, today),
            ],
            title: x.age_group === 'under15' ? 'ผู้เล่นอายุต่ำกว่า 15 ปี' : undefined,
            done: rv
              ? rv.decision === 'keep'
                ? `✓ ${T.name.ok}แล้ว`
                : `✓ ${T.name.no}แล้ว → ${x.name}`
              : (local ?? null),
            doneBy: rv ? `${rv.by ?? '—'} · ${reviewedAt(rv.at)}${rv.note ? ` · ${rv.note}` : ''}` : undefined,
            onOk: () => void onName(x, 'keep'),
            onNo: () => {
              setNote('');
              decideName.reset();
              setAsk({ kind: 'replace', name: x });
            },
          };
        });

  const paging = list.data?.paging;
  const pages = paging ? Math.max(1, Math.ceil(paging.total / paging.per_page)) : 1;

  return (
    <>
      <h1 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 26, lineHeight: '42px' }}>ตรวจสอบ</h1>
      <div role="tablist" aria-label="ประเภทงานตรวจ" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {(Object.keys(T) as Tab[]).map((k) => {
          const on = k === tab;
          const c = k === 'score' ? n?.plays : n?.names;
          return (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => pick(k)}
              style={{
                height: 42,
                padding: '0 16px',
                borderRadius: 10,
                border: `1.5px solid ${C.ink}`,
                background: on ? C.ink : '#FFFFFF',
                color: on ? C.cream : C.ink,
                fontFamily: HEAD,
                fontWeight: 600,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              {T[k].label} ({c ?? '…'})
            </button>
          );
        })}
      </div>

      <section
        role="tabpanel"
        aria-label={T[tab].label}
        style={{ background: '#FFFFFF', borderRadius: 16, padding: '18px 20px' }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            margin: '0 0 12px',
          }}
        >
          <p style={{ margin: 0, fontSize: 14.5, lineHeight: '22px', color: C.muted }}>
            {history ? `ประวัติการตรวจ${tab === 'score' ? 'คะแนน' : 'ชื่อ'} · ล่าสุดก่อน` : cur.hint}
          </p>
          {history ? (
            <button
              type="button"
              onClick={() => {
                show({ history: false });
              }}
              style={{ ...btnOutline, height: 38 }}
            >
              ‹ กลับไปรายการค้าง
            </button>
          ) : null}
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', minWidth: 720, borderCollapse: 'collapse', fontSize: 14 }}>
            {tab === 'score' ? (
              // column widths of the design table (score tab); the names tab keeps the automatic layout like the design
              <colgroup>
                {['12.6%', '18.7%', '8.5%', '18.3%', '7.5%', '34.4%'].map((w, i) => (
                  <col key={i} style={{ width: w }} />
                ))}
              </colgroup>
            ) : null}
            <thead>
              <tr style={{ textAlign: 'left', color: C.muted, fontSize: 13, borderBottom: `1px solid ${C.line}` }}>
                {cur.cols.map((c) => (
                  <th key={c} style={th}>
                    {c}
                  </th>
                ))}
                <th style={th}>{history ? 'ผลการตรวจ' : 'จัดการ'}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.key}
                  title={r.title}
                  aria-busy={busy === r.key || undefined}
                  style={{
                    borderBottom: `1px solid ${C.rowLine}`,
                    background: r.done && !history ? '#F7F4EC' : 'transparent',
                  }}
                >
                  <td style={{ ...td, fontWeight: 600 }}>{r.cells[0]}</td>
                  <td style={td}>{r.cells[1]}</td>
                  <td style={td}>{r.cells[2]}</td>
                  <td style={{ ...td, color: C.danger }}>{r.cells[3]}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>{r.cells[4]}</td>
                  <td style={{ padding: '10px 6px' }}>
                    {r.done ? (
                      <span style={doneText}>
                        {r.done}
                        {r.doneBy ? (
                          <span style={{ display: 'block', fontFamily: 'inherit', fontWeight: 500, fontSize: 12.5 }}>
                            {r.doneBy}
                          </span>
                        ) : null}
                      </span>
                    ) : (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" disabled={busy === r.key} onClick={r.onOk} style={okBtn}>
                          {cur.ok}
                        </button>
                        <button
                          type="button"
                          disabled={busy === r.key}
                          onClick={r.onNo}
                          aria-haspopup="dialog"
                          style={noBtn}
                        >
                          {cur.no}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {list.isPending || list.isError || rows.length === 0 ? (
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
                    ) : history ? (
                      'ยังไม่มีรายการที่ตรวจแล้ว'
                    ) : (
                      'ไม่มีรายการค้าง'
                    )}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        {pages > 1 ? <Pager page={pageNo} pages={pages} onPage={setPageNo} /> : null}
      </section>
      <p style={{ margin: 0, fontSize: 13.5, lineHeight: '22px', color: C.muted }}>
        ทุกการตัดสินบันทึกชื่อผู้ตรวจและเวลาไว้ใน
        <button
          type="button"
          onClick={() => {
            show({ history: true });
          }}
          aria-pressed={history}
          style={{
            border: 0,
            padding: 0,
            background: 'none',
            color: C.green,
            fontWeight: 600,
            fontSize: 'inherit',
            fontFamily: 'inherit',
            cursor: 'pointer',
          }}
        >
          ประวัติ
        </button>{' '}
        · คำขอคืนเงินอยู่ที่{' '}
        {me.data?.role === 'admin' ? (
          <Link to="/admin/finance" style={{ color: C.green, fontWeight: 600 }}>
            การเงินและผู้เล่น
          </Link>
        ) : (
          <span style={{ fontWeight: 600 }}>การเงินและผู้เล่น (ผู้ดูแลระบบ)</span>
        )}
      </p>

      <ConfirmDialog
        open={ask?.kind === 'void'}
        title={ask?.kind === 'void' ? `ตัดคะแนนของ ${ask.play.player.nickname}?` : ''}
        body={ask?.kind === 'void' ? <VoidBody p={ask.play} note={note} onNote={setNote} /> : null}
        confirmLabel={T.score.no}
        danger
        busy={decidePlay.isPending}
        error={<ErrorLine error={decidePlay.error} />}
        onClose={() => setAsk(null)}
        onConfirm={() => ask?.kind === 'void' && void onPlay(ask.play, 'void', note)}
      />
      <ConfirmDialog
        open={ask?.kind === 'replace'}
        title={ask?.kind === 'replace' ? `เปลี่ยนชื่อ ${ask.name.name} เป็นชื่อสุ่ม?` : ''}
        body={ask?.kind === 'replace' ? <ReplaceBody x={ask.name} note={note} onNote={setNote} /> : null}
        confirmLabel={T.name.no}
        danger
        busy={decideName.isPending}
        error={<ErrorLine error={decideName.error} />}
        onClose={() => setAsk(null)}
        onConfirm={() => ask?.kind === 'replace' && void onName(ask.name, 'replace', note)}
      />
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}

function NoteField({ note, onNote }: { note: string; onNote: (v: string) => void }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10, fontSize: 14, color: C.label }}>
      บันทึกของผู้ตรวจ (ไม่บังคับ)
      <textarea
        value={note}
        maxLength={255}
        rows={2}
        onChange={(e) => onNote(e.target.value)}
        style={{ ...field, height: 'auto', padding: '8px 12px', resize: 'vertical', lineHeight: 1.5 }}
      />
    </label>
  );
}

function VoidBody({ p, note, onNote }: { p: AdminReviewPlay; note: string; onNote: (v: string) => void }): ReactNode {
  return (
    <>
      <div>
        สถานี {stationText(p)} · {flagText(p)}
      </div>
      <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
        <li>
          ผลนี้ไม่นับขึ้นกระดาน คะแนนรอบ {fmt(p.run.run_score)} → {fmt(p.run.run_score_without)}
        </li>
        <li>คืน GP ที่ได้จากผลนี้ {fmt(p.gp_awarded)} GP และโบนัสรอบที่ไม่ครบเงื่อนไขแล้ว (ยอดไม่ติดลบ)</li>
        <li>การ์ดกลับไปเป็นผลที่ดีที่สุดครั้งก่อน (ไม่มี = ขั้น 0)</li>
      </ul>
      <NoteField note={note} onNote={onNote} />
    </>
  );
}

function ReplaceBody({
  x,
  note,
  onNote,
}: {
  x: AdminReviewName;
  note: string;
  onNote: (v: string) => void;
}): ReactNode {
  return (
    <>
      <div>
        ระบบจะตั้ง{x.kind === 'group' ? 'ชื่อกลุ่ม' : 'ชื่อเล่น'}ใหม่แบบสุ่มที่สุภาพ (เช่น {x.kind === 'group' ? 'ทีม' : ''}
        นักสำรวจใบไม้42) แทนที่ชื่อเดิมทันที และแสดงบนกระดานอีกครั้ง
      </div>
      <NoteField note={note} onNote={onNote} />
    </>
  );
}

function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
        gap: 8,
        marginTop: 12,
        fontSize: 14,
        color: C.muted,
      }}
    >
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} style={{ ...btnOutline, height: 38 }}>
        ‹ ก่อนหน้า
      </button>
      หน้า {page}/{pages}
      <button
        type="button"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
        style={{ ...btnOutline, height: 38 }}
      >
        ถัดไป ›
      </button>
    </div>
  );
}
