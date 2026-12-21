import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import type { AdminReviewDoneItem, AdminReviewName, AdminReviewPlay } from '@bcq/shared';
import {
  useDecideName,
  useDecidePlay,
  useReloadWaiting,
  useReviewCounts,
  useReviewDone,
  useReviewNames,
  useReviewPlays,
  useReviewSummary,
} from '@/api/adminReview';
import { useSessionExpired } from '../_shared/AdminShell';
import { nameInText } from '../_shared/nameInText';
import { Toast, useToast } from '../_shared/Toast';
import { C, T, W } from '../_shared/ui';
import {
  AdminShell,
  Button,
  EmptyState,
  LoadError,
  NumberStrip,
  Pager,
  Panel,
  SkeletonRows,
  TOURS,
  TableWrap,
  Tabs,
  Th,
  cellKey,
  tdStyle,
  useShellHead,
  useTab,
} from '../_shared/kit';
import RenameDialog from './RenameDialog';
import VoidDialog from './VoidDialog';
import { NO_REASON, doneText, flagText, groupWord, num, reviewError, stationText, waitText, whenText } from './text';

type Tab = 'score' | 'name' | 'done';
const KEYS = ['score', 'name', 'done'] as const;
const TOUR = { score: TOURS.review, name: TOURS.reviewNames, done: TOURS.review.slice(0, 1) };

export default function AdminReview() {
  const [tab, setTab] = useTab<Tab>(KEYS, 'score');
  return (
    <AdminShell active="review" title="เรื่องที่ต้องตรวจ" tour={TOUR[tab]}>
      <Review tab={tab} setTab={setTab} />
    </AdminShell>
  );
}

function Summary() {
  const summary = useReviewSummary();
  const s = summary.data;
  const oldest = s?.oldest;
  return (
    <NumberStrip
      label="รอตรวจ"
      value={num(s?.waiting ?? 0)}
      unit="เรื่อง"
      loading={!s}
      extra={
        summary.isError ? (
          <LoadError error={summary.error} onRetry={() => void summary.refetch()} retrying={summary.isFetching} />
        ) : null
      }
      items={[
        {
          label: 'รอนานที่สุด',
          value: oldest ? waitText(oldest.at) : 'ไม่มีเรื่องรอ',
          sub: oldest ? `${oldest.kind === 'play' ? 'คะแนนของ' : 'ชื่อ '}${nameInText(oldest.name).trim()}` : null,
        },
        {
          label: 'ตรวจแล้ววันนี้',
          value: `${num(s?.done_today ?? 0)} เรื่อง`,
          sub: 'ทุกครั้งบันทึกชื่อผู้ตรวจและเวลา',
        },
      ]}
    />
  );
}

type Ask = { kind: 'void'; play: AdminReviewPlay } | { kind: 'rename'; name: AdminReviewName } | null;

interface ReviewProps {
  tab: Tab;
  setTab: (tab: Tab) => void;
}

function Review({ tab, setTab }: ReviewProps) {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
  const counts = useReviewCounts();
  const plays = useReviewPlays(page, tab === 'score');
  const names = useReviewNames(page, tab === 'name');
  const finished = useReviewDone(page, tab === 'done');
  const list = { score: plays, name: names, done: finished }[tab];
  const decidePlay = useDecidePlay();
  const decideName = useDecideName();
  const reload = useReloadWaiting();
  const [decided, setDecided] = useState<Readonly<Record<string, string>>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, setAsk] = useState<Ask>(null);
  const [toast, showToast, clearToast] = useToast();
  useSessionExpired(list.error ?? counts.error);
  useShellHead({ updatedAt: list.dataUpdatedAt || undefined });

  const setPage = (p: number) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (p > 1) next.set('page', String(p));
        else next.delete('page');
        return next;
      },
      { replace: true, preventScrollReset: true },
    );

  const playKey = (p: AdminReviewPlay) => `play:${p.id}:${p.created_at}`;
  const nameKey = (x: AdminReviewName) => `${x.kind}:${x.id}:${x.last_report_at}`;

  const mark = (key: string, text: string, keys: string[], left: number) => {
    const next = { ...decided, [key]: text };
    setDecided(next);
    if (left === 0 || !keys.every((k) => next[k])) return;
    reload();
    setPage(1);
  };

  const confirmPlay = (p: AdminReviewPlay) => {
    const about = `คะแนนของ${nameInText(p.player.nickname)}`;
    setBusy(playKey(p));
    decidePlay.mutate(
      { id: p.id, body: { decision: 'ok', note: null } },
      {
        onSuccess: (r) => {
          showToast('ok', `ยืนยัน${about}แล้ว ขึ้นอันดับได้`);
          mark(playKey(p), 'ยืนยันคะแนนแล้ว', (plays.data?.items ?? []).map(playKey), r.counts.plays);
        },
        onError: (e) => showToast('err', reviewError(e, about)),
        onSettled: () => setBusy(null),
      },
    );
  };

  const keepName = (x: AdminReviewName) => {
    const about = `ชื่อ ${x.name} `;
    setBusy(nameKey(x));
    decideName.mutate(
      { kind: x.kind, id: x.id, body: { decision: 'keep', note: null } },
      {
        onSuccess: (r) => {
          showToast('ok', `${about}กลับไปขึ้นอันดับแล้ว`);
          mark(nameKey(x), 'ให้ใช้ชื่อนี้ต่อแล้ว', (names.data?.items ?? []).map(nameKey), r.counts.names);
        },
        onError: (e) => showToast('err', reviewError(e, about)),
        onSettled: () => setBusy(null),
      },
    );
  };

  const paging = list.data?.paging;
  const pages = paging ? Math.max(1, Math.ceil(paging.total / paging.per_page)) : 1;

  const decision = (key: string, ok: string, no: string, onOk: () => void, onNo: () => void): ReactNode => (
    <div style={{ minHeight: 48, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
      {decided[key] ? (
        <span style={{ fontWeight: W.strong, color: C.muted }}>{decided[key]}</span>
      ) : (
        <>
          <Button tone="soft" busy={busy === key} disabled={busy !== null} onClick={onOk}>
            {ok}
          </Button>
          <Button tone="softDanger" aria-haspopup="dialog" disabled={busy !== null} onClick={onNo}>
            {no}
          </Button>
        </>
      )}
    </div>
  );

  let body: ReactNode;
  if (!list.data) body = list.isError ? null : <SkeletonRows rows={5} height={60} label="กำลังโหลดเรื่องที่ต้องตรวจ" />;
  else if (tab === 'score')
    body = plays.data?.items.length ? (
      <TableWrap label="คะแนนผิดปกติ" minWidth={820} maxHeight="none">
        <Columns widths={['14%', '24%', '20%', '14%']} />
        <Heads labels={['ชื่อเล่น', 'สถานี', 'เหตุผล']} />
        <tbody>
          {plays.data.items.map((p) => (
            <tr key={playKey(p)}>
              <td style={cellKey()}>{p.player.nickname}</td>
              <td style={tdStyle()}>{stationText(p)}</td>
              <Reason>{flagText(p)}</Reason>
              <When at={p.created_at} />
              <td style={tdStyle('right')}>
                {decision(
                  playKey(p),
                  'ยืนยันคะแนน',
                  'ตัดคะแนน',
                  () => confirmPlay(p),
                  () => setAsk({ kind: 'void', play: p }),
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
    ) : (
      <EmptyState title="ไม่มีคะแนนที่รอตรวจ" hint="เมื่อระบบเจอผลเล่นที่เร็ว นาน หรือสูงผิดปกติ จะพักไว้ที่นี่ให้ตรวจ ตอนนี้ยังไม่ต้องทำอะไร" />
    );
  else if (tab === 'name')
    body = names.data?.items.length ? (
      <TableWrap label="ชื่อที่ถูกรายงาน" minWidth={820} maxHeight="none">
        <Columns widths={['18%', '20%', '16%', '14%']} />
        <Heads labels={['ชื่อเล่น', 'เหตุผล', 'รายงานโดย']} />
        <tbody>
          {names.data.items.map((x) => (
            <tr key={nameKey(x)}>
              <td style={cellKey()}>
                <div>{x.name}</div>
                {x.kind === 'group' ? (
                  <div style={{ fontSize: T.sm, fontWeight: W.regular, color: C.muted }}>ชื่อ{groupWord(x)}</div>
                ) : null}
              </td>
              <Reason>{x.reasons.join(' ') || NO_REASON}</Reason>
              <td style={tdStyle()}>{`ผู้เล่น ${num(x.reporters)} คน`}</td>
              <When at={x.last_report_at} />
              <td style={tdStyle('right')}>
                {decision(
                  nameKey(x),
                  'ชื่อนี้ใช้ได้',
                  'เปลี่ยนเป็นชื่อสุ่ม',
                  () => keepName(x),
                  () => setAsk({ kind: 'rename', name: x }),
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </TableWrap>
    ) : (
      <EmptyState title="ไม่มีชื่อที่รอตรวจ" hint="เมื่อผู้เล่นรายงานชื่อที่ไม่เหมาะสม ชื่อจะขึ้นที่นี่ให้ตรวจ ตอนนี้ยังไม่ต้องทำอะไร" />
    );
  else
    body = finished.data?.items.length ? (
      <DoneTable items={finished.data.items} />
    ) : (
      <EmptyState title="ยังไม่มีเรื่องที่ตรวจแล้ว" hint="เมื่อตัดสินคะแนนหรือชื่อ ผลจะขึ้นที่นี่พร้อมชื่อผู้ตรวจและเวลา" />
    );

  return (
    <>
      <Summary />
      <Tabs<Tab>
        label="เรื่องที่ต้องตรวจ"
        tabs={[
          { key: 'score', label: 'คะแนนผิดปกติ', count: counts.data?.plays },
          { key: 'name', label: 'ชื่อที่ถูกรายงาน', count: counts.data?.names },
          { key: 'done', label: 'ตรวจแล้ว' },
        ]}
        value={tab}
        onChange={setTab}
      />
      <Panel attached label={{ score: 'คะแนนผิดปกติ', name: 'ชื่อที่ถูกรายงาน', done: 'ตรวจแล้ว' }[tab]} note={NOTE[tab]}>
        {list.isError ? (
          <LoadError error={list.error} onRetry={() => void list.refetch()} retrying={list.isFetching} />
        ) : null}
        {body}
        {paging && (pages > 1 || page > 1) ? (
          <Pager
            page={page}
            pages={pages}
            onPage={setPage}
            total={paging.total}
            perPage={paging.per_page}
            unit="เรื่อง"
          />
        ) : null}
      </Panel>
      <VoidDialog
        play={ask?.kind === 'void' ? ask.play : null}
        onClose={() => setAsk(null)}
        onDone={(p, r, text) => {
          showToast('ok', text);
          mark(playKey(p), 'ตัดคะแนนแล้ว', (plays.data?.items ?? []).map(playKey), r.counts.plays);
        }}
      />
      <RenameDialog
        name={ask?.kind === 'rename' ? ask.name : null}
        onClose={() => setAsk(null)}
        onDone={(x, r) => {
          showToast('ok', `เปลี่ยนชื่อ ${x.name} เป็น ${r.name} แล้ว`);
          mark(nameKey(x), `เปลี่ยนเป็น ${r.name} แล้ว`, (names.data?.items ?? []).map(nameKey), r.counts.names);
        }}
      />
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}

const NOTE: Record<Tab, string> = {
  score: 'คะแนนที่พักไว้จะยังไม่ขึ้นอันดับจนกว่าจะตรวจ',
  name: 'ชื่อจะซ่อนจากอันดับระหว่างตรวจ ถ้าเปลี่ยนชื่อ ผู้เล่นจะได้รับแจ้งในเกม',
  done: 'เรื่องที่ตรวจล่าสุดอยู่บน',
};

function Columns({ widths }: { widths: string[] }) {
  return (
    <colgroup>
      {widths.map((width, i) => (
        <col key={i} style={{ width }} />
      ))}
      <col />
    </colgroup>
  );
}

function Heads({ labels }: { labels: string[] }) {
  return (
    <thead>
      <tr>
        {labels.map((label) => (
          <Th key={label}>{label}</Th>
        ))}
        <Th align="right">เวลา</Th>
        <Th align="right">
          <span className="sr-only">ตัดสิน</span>
        </Th>
      </tr>
    </thead>
  );
}

function Reason({ children }: { children: ReactNode }) {
  return <td style={{ ...tdStyle(), fontWeight: W.strong, color: C.offFg }}>{children}</td>;
}

function When({ at }: { at: string }) {
  return <td style={{ ...tdStyle('right'), whiteSpace: 'nowrap' }}>{whenText(at)}</td>;
}

function DoneTable({ items }: { items: AdminReviewDoneItem[] }) {
  return (
    <TableWrap label="เรื่องที่ตรวจแล้ว" minWidth={820} maxHeight="none">
      <Columns widths={['18%', '16%', '34%', '14%']} />
      <thead>
        <tr>
          <Th>ชื่อ</Th>
          <Th>เรื่อง</Th>
          <Th>ผลการตรวจ</Th>
          <Th>ผู้ตรวจ</Th>
          <Th align="right">เวลา</Th>
        </tr>
      </thead>
      <tbody>
        {items.map((x) => {
          const { subject, result, detail } = doneText(x);
          return (
            <tr key={x.id}>
              <td style={cellKey()}>{x.old_name ?? x.name}</td>
              <td style={tdStyle()}>{subject}</td>
              <td style={tdStyle()}>
                <div style={{ fontWeight: W.strong, color: C.ink }}>{result}</div>
                {detail ? <div style={{ fontSize: T.sm, color: C.muted }}>{detail}</div> : null}
              </td>
              <td style={tdStyle()}>{x.by ?? 'ไม่ทราบชื่อ'}</td>
              <When at={x.at} />
            </tr>
          );
        })}
      </tbody>
    </TableWrap>
  );
}
