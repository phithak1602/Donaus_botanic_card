// AdminFinance aside: find a player by phone (full or last 4 digits) or nickname, see runs / GP (phone masked, PDPA),
// change GP by hand with a reason (one staff_adjust ledger row + audit on the server, docs/08).
import { useEffect, useState, type CSSProperties } from 'react';
import type { AdminPlayerRow } from '@bcq/shared';
import { useAdminPlayer, useGpAdjust, usePlayerSearch } from '@/api/adminFinance';
import { isApiError, useFixtures } from '@/api/client';
import { ConfirmDialog } from '../_shared/Dialog';
import Choice from '../_shared/Choice';
import { C, NUM, T, W, errorText, thaiDate } from '../_shared/ui';
import {
  Button,
  Card,
  EmptyState,
  Field,
  LoadError,
  Pill,
  SkeletonRows,
  inputStyle,
  labelTextStyle,
} from '../_shared/kit';
import { bkkDate, fmt } from './format';

const AGE_TH = { adult: 'ผู้ใหญ่', under15: 'อายุต่ำกว่า 15 ปี' } as const;

function adjustError(e: unknown): string {
  if (isApiError(e, 'GP_NOT_ENOUGH')) return 'GP คงเหลือไม่พอให้ลด (ยอดต้องไม่ติดลบ)';
  if (isApiError(e, 'GP_ADJUST_TOO_LARGE')) {
    const max = (e.details as { max?: number } | undefined)?.max;
    return `ปรับได้ครั้งละไม่เกิน ${max ? fmt(max) : 'ที่ตั้งไว้'} GP`;
  }
  if (isApiError(e, 'PLAYER_NOT_FOUND')) return 'ไม่พบผู้เล่นนี้ (อาจลบบัญชีแล้ว)';
  return errorText(e);
}

export function PlayerPanel({ onToast }: { onToast: (kind: 'ok' | 'err', text: string) => void }) {
  // the design shows a search already made; only the demo (fixture) mode starts with it
  const demo = useFixtures();
  const [text, setText] = useState(demo ? '08X-XXX-4521' : '');
  const [q, setQ] = useState(text);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const search = usePlayerSearch(q);
  const rows = q.length >= 2 ? (search.data?.rows ?? []) : [];
  const id = picked != null && rows.some((r) => r.id === picked) ? picked : rows.length === 1 ? rows[0].id : null;
  const detail = useAdminPlayer(id);
  const player: AdminPlayerRow | undefined = detail.data ?? rows.find((r) => r.id === id);

  return (
    <Card title="ค้นหาผู้เล่น" style={{ gap: 12 }}>
      <Field label="เบอร์โทร หรือชื่อเล่น">
        <input
          type="search"
          inputMode="tel"
          aria-label="ค้นหาผู้เล่นด้วยเบอร์โทรหรือชื่อ"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setPicked(null);
          }}
          style={inputStyle}
        />
      </Field>
      {search.isError ? (
        <LoadError error={search.error} onRetry={() => search.refetch()} retrying={search.isFetching} />
      ) : null}
      {q.length >= 2 && !search.data && search.isFetching ? <SkeletonRows rows={2} label="กำลังค้นหาผู้เล่น" /> : null}
      {q.length >= 2 && search.data && rows.length === 0 ? (
        <EmptyState title="ไม่พบผู้เล่น" hint="ลองพิมพ์เบอร์โทรเต็ม เลข 4 ตัวท้าย หรือชื่อเล่นอีกครั้ง" />
      ) : null}
      {rows.length > 1 ? (
        <ul
          aria-label="ผลการค้นหา"
          style={{
            margin: 0,
            padding: 0,
            listStyle: 'none',
            display: 'flex',
            flexDirection: 'column',
            borderTop: `1px solid ${C.rowLine}`,
          }}
        >
          {rows.map((r) => (
            <li key={r.id} style={{ borderBottom: `1px solid ${C.rowLine}` }}>
              <button
                type="button"
                aria-pressed={r.id === id}
                onClick={() => setPicked(r.id)}
                style={{
                  width: '100%',
                  minHeight: 44,
                  textAlign: 'left',
                  border: 'none',
                  padding: '6px 10px',
                  background: r.id === id ? C.okBg : 'transparent',
                  font: 'inherit',
                  fontSize: T.sm,
                  lineHeight: 1.6,
                  color: C.ink,
                  cursor: 'pointer',
                  ...NUM,
                }}
              >
                <b style={{ fontWeight: W.strong }}>{r.nickname}</b> {r.phone_masked} {fmt(r.gp)} GP
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {player ? (
        <>
          <div
            style={{
              borderTop: `1px solid ${C.rowLine}`,
              paddingTop: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 2,
              fontSize: T.sm,
              lineHeight: 1.6,
            }}
          >
            <span
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
                fontWeight: W.strong,
                fontSize: T.md,
                lineHeight: 1.6,
              }}
            >
              {player.nickname}
              {player.nickname_status === 'reported' ? <Pill tone="danger">ถูกรายงาน</Pill> : null}
            </span>
            <span style={NUM}>
              ซื้อแล้ว {fmt(player.runs)} รอบ, GP คงเหลือ {fmt(player.gp)}
            </span>
            <span style={{ color: C.muted }}>
              ลงทะเบียน {thaiDate(bkkDate(player.created_at))} {AGE_TH[player.age_group]}{' '}
              <span title="เบอร์โทรแสดงบางส่วน (PDPA)">{player.phone_masked}</span>
            </span>
          </div>
          <GpAdjust player={player} onToast={onToast} />
        </>
      ) : null}
    </Card>
  );
}

const area: CSSProperties = { ...inputStyle, height: 84, padding: '10px 12px', resize: 'vertical' };

function GpAdjust({
  player,
  onToast,
}: {
  player: AdminPlayerRow;
  onToast: (kind: 'ok' | 'err', text: string) => void;
}) {
  const [sign, setSign] = useState<1 | -1>(1);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  const [confirm, setConfirm] = useState(false);
  const adjust = useGpAdjust();
  const n = Number(amount);
  const delta = sign * n;

  const check = () => {
    if (!Number.isInteger(n) || n <= 0) return setProblem('ใส่จำนวน GP เป็นจำนวนเต็มมากกว่า 0');
    if (reason.trim().length < 3) return setProblem('ต้องใส่เหตุผล (อย่างน้อย 3 ตัวอักษร)');
    if (player.gp + delta < 0) return setProblem('GP คงเหลือไม่พอให้ลด (ยอดต้องไม่ติดลบ)');
    setProblem('');
    adjust.reset();
    setConfirm(true);
  };
  const save = () =>
    adjust.mutate(
      { id: player.id, body: { delta, reason: reason.trim() } },
      {
        onSuccess: (r) => {
          setConfirm(false);
          setAmount('');
          setReason('');
          onToast('ok', `บันทึกแล้ว ${player.nickname} มี GP ${fmt(r.player.gp)}`);
        },
      },
    );

  return (
    <div
      style={{ borderTop: `1px solid ${C.rowLine}`, paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      <h3 style={{ margin: 0, fontWeight: W.strong, fontSize: T.md, lineHeight: 1.6, color: C.ink }}>ปรับ GP ด้วยมือ</h3>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, alignItems: 'end' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
          <span style={labelTextStyle}>เพิ่มหรือลด</span>
          <Choice<'1' | '-1'>
            label="เพิ่มหรือลด"
            value={sign === -1 ? '-1' : '1'}
            onChange={(v) => setSign(v === '-1' ? -1 : 1)}
            style={{ fontSize: T.sm }}
            options={[
              { value: '1', label: '+ เพิ่ม' },
              { value: '-1', label: '− ลด' },
            ]}
          />
        </div>
        <Field label="จำนวน GP">
          <input
            inputMode="numeric"
            aria-label="จำนวน GP"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))}
            style={{ ...inputStyle, ...NUM }}
          />
        </Field>
      </div>
      <Field label="เหตุผล (บังคับ)" hint="เช่น ระบบล่มระหว่างเกม" error={problem} reserveError>
        <textarea
          required
          aria-label="เหตุผล"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={255}
          style={area}
        />
      </Field>
      <Button variant="primary" onClick={check}>
        บันทึกการปรับ GP
      </Button>
      <ConfirmDialog
        open={confirm}
        title="ยืนยันการปรับ GP"
        body={
          <>
            {sign > 0 ? 'เพิ่ม' : 'ลด'} <b style={{ fontWeight: W.strong }}>{fmt(n)} GP</b> {sign > 0 ? 'ให้' : 'ของ'}{' '}
            {player.nickname} ({player.phone_masked})
            <br />
            <span style={NUM}>
              GP คงเหลือ {fmt(player.gp)} → {fmt(player.gp + delta)}
            </span>
            <br />
            เหตุผล: {reason.trim()}
            <br />
            <span style={{ fontSize: T.sm, color: C.muted }}>
              บันทึกลงประวัติ GP พร้อมชื่อผู้ทำรายการ แก้ไขภายหลังไม่ได้ (ปรับกลับได้ด้วยรายการใหม่)
            </span>
          </>
        }
        confirmLabel="บันทึก"
        busy={adjust.isPending}
        danger={sign < 0}
        error={
          <div
            role={adjust.isError ? 'alert' : undefined}
            style={{ minHeight: 23, color: C.danger, fontSize: T.sm, fontWeight: W.strong, lineHeight: 1.6 }}
          >
            {adjust.isError ? adjustError(adjust.error) : null}
          </div>
        }
        onConfirm={save}
        onClose={() => setConfirm(false)}
      />
    </div>
  );
}
