// AdminFinance aside: find a player by phone (full or last 4 digits) or nickname, see runs / GP (phone masked, PDPA),
// change GP by hand with a reason (one staff_adjust ledger row + audit on the server, docs/08).
import { useEffect, useState, type CSSProperties } from 'react';
import type { AdminPlayerRow } from '@bcq/shared';
import { useAdminPlayer, useGpAdjust, usePlayerSearch } from '@/api/adminFinance';
import { isApiError, useFixtures } from '@/api/client';
import { ConfirmDialog } from '../_shared/Dialog';
import { ErrorLine } from '../_shared/AdminShell';
import Choice from '../_shared/Choice';
import { C, HEAD, btnPrimary, errorText, field, thaiDate } from '../_shared/ui';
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
    <section aria-labelledby="fin-player" style={{ background: C.card, borderRadius: 16, padding: '18px 20px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2 id="fin-player" style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 18, lineHeight: '32px' }}>
        ค้นหาผู้เล่น
      </h2>
      <input
        type="search"
        inputMode="tel"
        aria-label="ค้นหาผู้เล่นด้วยเบอร์โทรหรือชื่อ"
        placeholder="เบอร์โทร หรือชื่อเล่น"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setPicked(null);
        }}
        style={field}
      />
      {search.isError ? <ErrorLine error={search.error} /> : null}
      {q.length >= 2 && search.data && rows.length === 0 ? <div style={{ fontSize: 14, color: C.muted }}>ไม่พบผู้เล่น</div> : null}
      {rows.length > 1 ? (
        <ul aria-label="ผลการค้นหา" style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {rows.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                aria-pressed={r.id === id}
                onClick={() => setPicked(r.id)}
                style={{
                  width: '100%',
                  minHeight: 40,
                  textAlign: 'left',
                  border: `1px solid ${r.id === id ? C.ink : C.line}`,
                  borderRadius: 10,
                  padding: '4px 10px',
                  background: r.id === id ? C.okBg : '#FFFFFF',
                  font: 'inherit',
                  fontSize: 14,
                  color: C.ink,
                }}
              >
                <b style={{ fontFamily: HEAD, fontWeight: 600 }}>{r.nickname}</b> {r.phone_masked} {fmt(r.gp)} GP
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {player ? (
        <>
          <div style={{ border: `1px solid ${C.line}`, borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 14, lineHeight: '22px' }}>
            <span style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 16, lineHeight: '24px' }}>
              {player.nickname}
              {player.nickname_status === 'reported' ? <span style={{ fontWeight: 400, fontSize: 13, color: C.issue }}> ถูกรายงาน</span> : null}
            </span>
            <span>
              ซื้อแล้ว {fmt(player.runs)} รอบ, GP คงเหลือ {fmt(player.gp)}
            </span>
            <span style={{ color: C.muted }}>
              ลงทะเบียน {thaiDate(bkkDate(player.created_at))} {AGE_TH[player.age_group]} <span title="เบอร์โทรแสดงบางส่วน (PDPA)">{player.phone_masked}</span>
            </span>
          </div>
          <GpAdjust player={player} onToast={onToast} />
        </>
      ) : null}
    </section>
  );
}

const area: CSSProperties = { ...field, height: 64, padding: '10px 12px', resize: 'vertical', lineHeight: 1.4 };

function GpAdjust({ player, onToast }: { player: AdminPlayerRow; onToast: (kind: 'ok' | 'err', text: string) => void }) {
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
    <>
      <div style={{ fontFamily: HEAD, fontWeight: 600, fontSize: 15, lineHeight: '23px' }}>ปรับ GP ด้วยมือ</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <Choice<'1' | '-1'>
          label="เพิ่มหรือลด"
          value={sign === -1 ? '-1' : '1'}
          onChange={(v) => setSign(v === '-1' ? -1 : 1)}
          options={[
            { value: '1', label: '+ เพิ่ม' },
            { value: '-1', label: '− ลด' },
          ]}
        />
        <input
          inputMode="numeric"
          aria-label="จำนวน GP"
          placeholder="จำนวน GP"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))}
          style={field}
        />
      </div>
      <textarea required aria-label="เหตุผล" placeholder="เหตุผล (บังคับ) เช่น ระบบล่มระหว่างเกม" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={255} style={area} />
      {problem ? (
        <div role="alert" style={{ fontSize: 14, color: C.danger }}>
          {problem}
        </div>
      ) : null}
      <button type="button" onClick={check} style={{ ...btnPrimary, justifyContent: 'center' }}>
        บันทึกการปรับ GP
      </button>
      <ConfirmDialog
        open={confirm}
        title="ยืนยันการปรับ GP"
        body={
          <>
            {sign > 0 ? 'เพิ่ม' : 'ลด'} <b>{fmt(n)} GP</b> {sign > 0 ? 'ให้' : 'ของ'} {player.nickname} ({player.phone_masked})
            <br />
            GP คงเหลือ {fmt(player.gp)} → {fmt(player.gp + delta)}
            <br />
            เหตุผล: {reason.trim()}
            <br />
            <span style={{ fontSize: 13.5, color: C.muted }}>บันทึกลงประวัติ GP พร้อมชื่อผู้ทำรายการ แก้ไขภายหลังไม่ได้ (ปรับกลับได้ด้วยรายการใหม่)</span>
          </>
        }
        confirmLabel="บันทึก"
        busy={adjust.isPending}
        danger={sign < 0}
        error={adjust.isError ? <div role="alert" style={{ color: C.danger, fontSize: 14 }}>{adjustError(adjust.error)}</div> : null}
        onConfirm={save}
        onClose={() => setConfirm(false)}
      />
    </>
  );
}
