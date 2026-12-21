import { useState } from 'react';
import type { AdminConfigVersion, AdminGameConfigDetail, ConfigTarget } from '@bcq/shared';
import { useGameConfigVersions, useReuseVersion } from '@/api/adminGameConfig';
import Choice from '../_shared/Choice';
import { Dialog, DialogActions } from '../_shared/Dialog';
import { C, NUM, T, W } from '../_shared/ui';
import {
  Button,
  EmptyState,
  Field,
  LoadError,
  Panel,
  Pill,
  SkeletonRows,
  TableWrap,
  Th,
  inputStyle,
  tdStyle,
} from '../_shared/kit';
import { WarnSlot } from '../AdminSettings/fields';
import { Keep, type Notify } from './ConfigForm';
import { EFFECTIVE_OPTIONS, configErrorText, effectiveText, whenText, type Effective } from './format';

export interface HistoryProps {
  target: ConfigTarget;
  detail: AdminGameConfigDetail;
  name: string;
  notify: Notify;
}

const COLS = 5;
const muted = { fontSize: T.xs, color: C.muted, lineHeight: 1.6 } as const;

export default function History({ target, detail, name, notify }: HistoryProps) {
  const [pages, setPages] = useState<(number | undefined)[]>([undefined]);
  const [reuse, setReuse] = useState<AdminConfigVersion | null>(null);
  return (
    <Panel title="ประวัติความยาก" note="ทุกฉบับที่เคยเผยแพร่ การใช้ฉบับเก่าอีกครั้งคือเผยแพร่ฉบับใหม่ที่ค่าเท่ากัน">
      <TableWrap label="ประวัติฉบับ" minWidth={760} maxHeight="none">
        <colgroup>
          {['22%', '22%', '16%', '24%', '16%'].map((w, i) => (
            <col key={i} style={{ width: w }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <Th>ฉบับ</Th>
            <Th>มีผลตั้งแต่</Th>
            <Th>ผู้เผยแพร่</Th>
            <Th>หมายเหตุ</Th>
            <Th align="right">ย้อนกลับ</Th>
          </tr>
        </thead>
        <tbody>
          {pages.map((before, i) => (
            <Page
              key={before ?? 'first'}
              target={target}
              detail={detail}
              before={before}
              first={i === 0}
              last={i === pages.length - 1}
              onMore={(no) => setPages((p) => [...p, no])}
              onReuse={setReuse}
            />
          ))}
        </tbody>
      </TableWrap>
      {reuse ? (
        <ReuseDialog
          key={reuse.version_no}
          target={target}
          name={name}
          version={reuse}
          onClose={() => setReuse(null)}
          onDone={(v) => {
            setReuse(null);
            notify(
              'ok',
              `เผยแพร่ฉบับที่ ${v.version_no} (ค่าเท่ากับฉบับที่ ${reuse.version_no}) มีผล ${whenText(v.effective_at)}`,
            );
          }}
        />
      ) : null}
    </Panel>
  );
}

interface PageProps {
  target: ConfigTarget;
  detail: AdminGameConfigDetail;
  before: number | undefined;
  first: boolean;
  last: boolean;
  onMore: (before: number) => void;
  onReuse: (v: AdminConfigVersion) => void;
}

function Page({ target, detail, before, first, last, onMore, onReuse }: PageProps) {
  const q = useGameConfigVersions(target, before);
  if (q.isError)
    return (
      <tr>
        <td colSpan={COLS} style={tdStyle()}>
          <LoadError error={q.error} onRetry={() => void q.refetch()} retrying={q.isFetching} />
        </td>
      </tr>
    );
  if (q.isPending)
    return (
      <tr>
        <td colSpan={COLS} style={tdStyle()}>
          <SkeletonRows rows={first ? 3 : 2} height={30} label="กำลังโหลดประวัติ" />
        </td>
      </tr>
    );
  const list = q.data.versions;
  if (first && list.length === 0)
    return (
      <tr>
        <td colSpan={COLS} style={tdStyle()}>
          <EmptyState title="ยังไม่มีฉบับที่เผยแพร่" hint="ฉบับแรกสร้างจากค่าเดิมของระบบเมื่อเปิดหน้านี้ครั้งแรก ลองโหลดหน้านี้ใหม่" />
        </td>
      </tr>
    );
  const oldest = list[list.length - 1];
  return (
    <>
      {list.map((v) => (
        <VersionRow key={v.version_no} v={v} detail={detail} onReuse={() => onReuse(v)} />
      ))}
      {last && q.data.has_more && oldest ? (
        <tr>
          <td colSpan={COLS} style={{ ...tdStyle('center'), borderBottom: 0 }}>
            <Button size="sm" onClick={() => onMore(oldest.version_no)}>
              ดูฉบับเก่ากว่า
            </Button>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function VersionRow({
  v,
  detail,
  onReuse,
}: {
  v: AdminConfigVersion;
  detail: AdminGameConfigDetail;
  onReuse: () => void;
}) {
  const isLive = v.version_no === detail.live.version_no;
  const isPending = v.version_no === detail.pending?.version_no;
  const cancelled = v.cancelled_at !== null;
  return (
    <tr>
      <td style={tdStyle()}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <span style={{ fontWeight: W.strong, color: C.ink, ...NUM }}>ฉบับที่ {v.version_no}</span>
          {isLive ? <Pill tone="ok">ใช้อยู่</Pill> : null}
          {isPending ? <Pill tone="info">รอมีผล</Pill> : null}
          {cancelled ? <Pill tone="neutral">ยกเลิกแล้ว</Pill> : null}
        </div>
      </td>
      <td style={{ ...tdStyle(), ...NUM }}>
        <div>{effectiveText(v)}</div>
        {v.cancelled_at ? <div style={muted}>ยกเลิกเมื่อ {whenText(v.cancelled_at)}</div> : null}
      </td>
      <td style={tdStyle()}>{v.created_by_name ?? 'ระบบ (ค่าตั้งต้น)'}</td>
      <td style={tdStyle()}>
        <div style={{ overflowWrap: 'anywhere' }}>{v.note ?? '–'}</div>
        {v.source_version_no !== null ? <div style={{ ...muted, ...NUM }}>มาจากฉบับ {v.source_version_no}</div> : null}
      </td>
      <td style={tdStyle('right')}>
        {isLive || isPending ? null : (
          <Button size="sm" onClick={onReuse}>
            ใช้ฉบับนี้อีกครั้ง
          </Button>
        )}
      </td>
    </tr>
  );
}

interface ReuseDialogProps {
  target: ConfigTarget;
  name: string;
  version: AdminConfigVersion;
  onClose: () => void;
  onDone: (v: AdminConfigVersion) => void;
}

function ReuseDialog({ target, name, version, onClose, onDone }: ReuseDialogProps) {
  const m = useReuseVersion();
  const [effective, setEffective] = useState<Effective>('midnight');
  const [note, setNote] = useState('');
  const no = version.version_no;
  const send = () => {
    const text = note.trim();
    m.mutate({ target, versionNo: no, body: { effective, ...(text ? { note: text } : {}) } }, { onSuccess: onDone });
  };
  return (
    <Dialog open onClose={() => !m.isPending && onClose()} title={`ใช้ฉบับที่ ${no} อีกครั้ง?`}>
      <div style={{ fontSize: T.md, lineHeight: 1.6, color: C.label }}>
        ระบบจะเผยแพร่ฉบับใหม่ของ {name} ที่ค่าเท่ากับฉบับที่ {no} ประวัติเดิมไม่ถูกแก้{' '}
        {target === 'explorer' ? (
          'ผู้เล่นที่เริ่มเล่นไปแล้วยังเล่นด้วยค่าเดิมจนจบรอบนั้น'
        ) : (
          <>
            <Keep>ผู้เล่น</Keep>ที่สแกนด่านไปแล้วยังเล่นด้วยค่าเดิม<Keep>จนเช็กอินหมดอายุ</Keep>
          </>
        )}
      </div>
      <Field label="เวลามีผล">
        <Choice<Effective>
          label="เวลามีผล"
          value={effective}
          disabled={m.isPending}
          options={EFFECTIVE_OPTIONS}
          onChange={setEffective}
        />
      </Field>
      <Field label="หมายเหตุ (ถ้ามี)">
        <input
          value={note}
          maxLength={255}
          disabled={m.isPending}
          onChange={(e) => setNote(e.target.value)}
          style={inputStyle}
        />
      </Field>
      <WarnSlot msg={m.error ? configErrorText(m.error) : null} lines={2} />
      <DialogActions>
        <Button disabled={m.isPending} onClick={onClose}>
          ยกเลิก
        </Button>
        <Button variant="primary" busy={m.isPending} onClick={send}>
          ใช้ฉบับที่ {no} อีกครั้ง
        </Button>
      </DialogActions>
    </Dialog>
  );
}
