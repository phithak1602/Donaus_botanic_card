// AdminReview (/admin/review) · design: handoff/design/screens/AdminReview.dc.html (docs/02, docs/08, 04 §6 §10).
// Two queues in tabs: held scores (flagged plays: ยืนยันคะแนน / ตัดคะแนน) and reported names (ชื่อนี้ใช้ได้ /
// เปลี่ยนเป็นชื่อสุ่ม). Void and replace ask first (what happens + an optional reviewer note). A decided row stays
// in the list marked "✓ … แล้ว" like the design until the next load. "ประวัติ" in the footer opens the decided
// items (who and when). The tab counts and the menu badge come from the server.
import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { zonedDate, type AdminReviewName, type AdminReviewPlay, type GameId, type ReviewListStatus } from '@bcq/shared';
import { useAdminReviewCounts, useDecideName, useDecidePlay, useReviewNames, useReviewPlays } from '@/api/adminReview';
import { useStaffMe } from '@/api/walk';
import { AdminShell, ErrorLine, useSessionExpired } from '../_shared/AdminShell';
import { ConfirmDialog } from '../_shared/Dialog';
import { Toast, useToast } from '../_shared/Toast';
import { C, GAME_TH, NUM, T, W, errorText, thaiDate } from '../_shared/ui';
import {
  Button,
  EmptyState,
  Field,
  LoadError,
  PageHeader,
  SkeletonRows,
  TableWrap,
  Th,
  buttonStyle,
  cardStyle,
  inputStyle,
  tdStyle,
} from '../_shared/kit';

type Tab = 'score' | 'name';

const TAB = {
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

export default function AdminReview() {
  const me = useStaffMe();
  const counts = useAdminReviewCounts(!!me.data);
  const total = counts.data ? counts.data.plays + counts.data.names : undefined;
  return (
    <AdminShell active="review" title="เรื่องที่ต้องตรวจ" reviewCount={total}>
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
  return out.join(', ') || 'ผิดปกติ';
}

const stationText = (p: AdminReviewPlay) => {
  const game = GAME_TH[p.game_type as GameId] ?? p.game_type;
  if (p.station_id != null) return `${p.station_id} ${game}`;
  return `แว่นขยาย${p.spot?.code ? ` ${p.spot.code}` : ''} ${game}`;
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
  return parts.filter(Boolean).join(', ');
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

  const cur = TAB[tab];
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
        const gp = r.gp_reversed ? ` คืน ${fmt(r.gp_reversed)} GP` : '';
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
        [`${x.kind}:${x.id}`]: decision === 'keep' ? `✓ ${TAB.name.ok}แล้ว` : `✓ ${TAB.name.no}แล้ว → ${r.name}`,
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
          done: p.status === 'pending' ? null : `✓ ${p.status === 'confirmed' ? TAB.score.ok : TAB.score.no}แล้ว`,
          doneBy: p.reviewed
            ? `${p.reviewed.by ?? '—'} ${reviewedAt(p.reviewed.at)}${p.reviewed.note ? ` ${p.reviewed.note}` : ''}`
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
                ? `✓ ${TAB.name.ok}แล้ว`
                : `✓ ${TAB.name.no}แล้ว → ${x.name}`
              : (local ?? null),
            doneBy: rv ? `${rv.by ?? '—'} ${reviewedAt(rv.at)}${rv.note ? ` ${rv.note}` : ''}` : undefined,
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
      <PageHeader title="เรื่องที่ต้องตรวจ" />
      <div role="tablist" aria-label="ประเภทงานตรวจ" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {(Object.keys(TAB) as Tab[]).map((k) => {
          const on = k === tab;
          const c = k === 'score' ? n?.plays : n?.names;
          return (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => pick(k)}
              style={buttonStyle(on ? 'primary' : 'secondary')}
            >
              {TAB[k].label}{' '}
              <span style={{ display: 'inline-block', minWidth: '3.5ch', textAlign: 'center', ...NUM }}>
                ({c ?? '…'})
              </span>
            </button>
          );
        })}
      </div>

      <section
        role="tabpanel"
        aria-label={TAB[tab].label}
        style={{ ...cardStyle, display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            minHeight: 34,
          }}
        >
          <p style={{ margin: 0, fontSize: T.sm, lineHeight: 1.6, color: C.muted }}>
            {history ? `ประวัติการตรวจ${tab === 'score' ? 'คะแนน' : 'ชื่อ'} ล่าสุดก่อน` : cur.hint}
          </p>
          {history ? (
            <Button
              size="sm"
              onClick={() => {
                show({ history: false });
              }}
            >
              ‹ กลับไปรายการค้าง
            </Button>
          ) : null}
        </div>
        {list.isError ? (
          <LoadError error={list.error} onRetry={() => list.refetch()} retrying={list.isFetching} />
        ) : null}
        {rows.length ? (
          <TableWrap label={TAB[tab].label} minWidth={760} maxHeight="none">
            {tab === 'score' ? (
              <colgroup>
                {['12.6%', '18.7%', '8.5%', '18.3%', '7.5%', '34.4%'].map((w, i) => (
                  <col key={i} style={{ width: w }} />
                ))}
              </colgroup>
            ) : null}
            <thead>
              <tr>
                {cur.cols.map((c, i) => (
                  <Th key={c} align={i === 2 ? 'right' : 'left'}>
                    {c}
                  </Th>
                ))}
                <Th>{history ? 'ผลการตรวจ' : 'จัดการ'}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.key}
                  title={r.title}
                  aria-busy={busy === r.key || undefined}
                  style={{ background: r.done && !history ? C.subtle : 'transparent' }}
                >
                  <td style={{ ...tdStyle(), fontWeight: W.strong }}>{r.cells[0]}</td>
                  <td style={tdStyle()}>{r.cells[1]}</td>
                  <td style={tdStyle('right')}>{r.cells[2]}</td>
                  <td style={{ ...tdStyle(), color: C.danger }}>{r.cells[3]}</td>
                  <td style={{ ...tdStyle(), whiteSpace: 'nowrap' }}>{r.cells[4]}</td>
                  <td style={tdStyle()}>
                    <div style={{ minHeight: 42, display: 'flex', alignItems: 'center' }}>
                      {r.done ? (
                        <span style={{ fontWeight: W.strong, fontSize: T.xs, lineHeight: 1.6, color: C.muted }}>
                          {r.done}
                          {r.doneBy ? (
                            <span style={{ display: 'block', fontWeight: W.regular }}>{r.doneBy}</span>
                          ) : null}
                        </span>
                      ) : (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <Button variant="primary" size="sm" busy={busy === r.key} onClick={r.onOk}>
                            {cur.ok}
                          </Button>
                          <Button
                            size="sm"
                            disabled={busy === r.key}
                            onClick={r.onNo}
                            aria-haspopup="dialog"
                            style={{ color: C.danger, borderColor: C.issue }}
                          >
                            {cur.no}
                          </Button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        ) : list.isPending ? (
          <SkeletonRows rows={5} height={28} />
        ) : list.isError ? null : history ? (
          <EmptyState title="ยังไม่มีรายการที่ตรวจแล้ว" hint="รายการที่ตัดสินแล้วจะขึ้นที่นี่ พร้อมชื่อผู้ตรวจและเวลา" />
        ) : (
          <EmptyState
            title="ไม่มีรายการค้าง"
            hint={
              tab === 'score'
                ? 'คะแนนที่ระบบพักไว้จะขึ้นที่นี่ให้ตรวจ ตอนนี้ยังไม่ต้องทำอะไร'
                : 'ชื่อที่ผู้เล่นรายงานจะขึ้นที่นี่ให้ตรวจ ตอนนี้ยังไม่ต้องทำอะไร'
            }
          />
        )}
        {pages > 1 ? <Pager page={pageNo} pages={pages} onPage={setPageNo} /> : null}
      </section>
      <p style={{ margin: 0, fontSize: T.sm, lineHeight: 1.6, color: C.muted }}>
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
            fontWeight: W.strong,
            fontSize: 'inherit',
            fontFamily: 'inherit',
            lineHeight: 'inherit',
            cursor: 'pointer',
          }}
        >
          ประวัติ
        </button>{' '}
        คำขอคืนเงินอยู่ที่{' '}
        {me.data?.role === 'admin' ? (
          <Link to="/admin/finance" style={{ color: C.green, fontWeight: W.strong }}>
            หน้าการเงิน
          </Link>
        ) : (
          <span style={{ fontWeight: W.strong }}>หน้าการเงิน (ผู้ดูแลระบบ)</span>
        )}
      </p>

      <ConfirmDialog
        open={ask?.kind === 'void'}
        title={ask?.kind === 'void' ? `ตัดคะแนนของ ${ask.play.player.nickname}?` : ''}
        body={ask?.kind === 'void' ? <VoidBody p={ask.play} note={note} onNote={setNote} /> : null}
        confirmLabel={TAB.score.no}
        danger
        busy={decidePlay.isPending}
        error={<ReservedError error={decidePlay.error} />}
        onClose={() => setAsk(null)}
        onConfirm={() => ask?.kind === 'void' && void onPlay(ask.play, 'void', note)}
      />
      <ConfirmDialog
        open={ask?.kind === 'replace'}
        title={ask?.kind === 'replace' ? `เปลี่ยนชื่อ ${ask.name.name} เป็นชื่อสุ่ม?` : ''}
        body={ask?.kind === 'replace' ? <ReplaceBody x={ask.name} note={note} onNote={setNote} /> : null}
        confirmLabel={TAB.name.no}
        danger
        busy={decideName.isPending}
        error={<ReservedError error={decideName.error} />}
        onClose={() => setAsk(null)}
        onConfirm={() => ask?.kind === 'replace' && void onName(ask.name, 'replace', note)}
      />
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}

function ReservedError({ error }: { error: unknown }) {
  return (
    <div style={{ minHeight: 23 }}>
      <ErrorLine error={error} />
    </div>
  );
}

function NoteField({ note, onNote }: { note: string; onNote: (v: string) => void }) {
  return (
    <Field label="บันทึกของผู้ตรวจ (ไม่บังคับ)" style={{ marginTop: 10 }}>
      <textarea
        value={note}
        maxLength={255}
        rows={2}
        onChange={(e) => onNote(e.target.value)}
        style={{ ...inputStyle, height: 'auto', padding: '8px 12px', resize: 'vertical' }}
      />
    </Field>
  );
}

function VoidBody({ p, note, onNote }: { p: AdminReviewPlay; note: string; onNote: (v: string) => void }): ReactNode {
  return (
    <>
      <div>
        สถานี {stationText(p)} {flagText(p)}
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
        fontSize: T.sm,
        lineHeight: 1.6,
        color: C.muted,
        ...NUM,
      }}
    >
      <Button size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        ‹ ก่อนหน้า
      </Button>
      หน้า {page}/{pages}
      <Button size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        ถัดไป ›
      </Button>
    </div>
  );
}
