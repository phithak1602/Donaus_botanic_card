// One station: open/close (with the note players and staff see), today's QR code and emergency rotation.
// Opened from the status pill of a row in AdminStations.
import { useState } from 'react';
import { Link } from 'react-router';
import type { AdminStationRow, QrPrintRow } from '@bcq/shared';
import { QrImage } from '@/components/QrImage';
import { useRotateQr } from '@/api/walk';
import { Dialog, DialogActions } from '../_shared/Dialog';
import { ErrorLine } from '../_shared/AdminShell';
import {
  C,
  GAME_TH,
  HEAD,
  btnOutline,
  btnPrimary,
  errorText,
  field,
  isLens,
  stationLabel,
} from '../_shared/ui';

const REASON_MAX = 160;

export function StationDialog({
  station: s,
  qr,
  qrError,
  busy,
  onPatch,
  onClose,
  onRotated,
}: {
  station: AdminStationRow;
  qr: QrPrintRow | undefined;
  qrError: unknown;
  busy: boolean;
  onPatch: (patch: { active?: boolean; closed_reason?: string | null }, ok: string) => Promise<boolean>;
  onClose: () => void;
  onRotated: (text: string) => void;
}) {
  const [reason, setReason] = useState(s.closed_reason ?? '');
  const [formError, setFormError] = useState('');
  const [confirmRotate, setConfirmRotate] = useState(false);
  const rotate = useRotateQr();
  const lens = isLens(s);
  const label = stationLabel(s);
  const name = lens ? `◇ ${GAME_TH.explorer_lens}` : `สถานี ${s.id} · โรงเรือน${s.name.th ?? ''}`;
  const trimmed = reason.trim();

  async function close() {
    if (!trimmed) {
      setFormError('ใส่เหตุผลที่ปิดสถานี (พนักงานคนอื่นเห็นในตาราง)');
      return;
    }
    setFormError('');
    if (await onPatch({ active: false, closed_reason: trimmed }, `ปิด${label}แล้ว`)) onClose();
  }
  async function open() {
    setFormError('');
    if (await onPatch({ active: true, closed_reason: null }, `เปิด${label}แล้ว`)) onClose();
  }
  async function saveNote() {
    setFormError('');
    await onPatch({ closed_reason: trimmed || null }, `บันทึกข้อความแจ้งปัญหา${label}แล้ว`);
  }
  function doRotate() {
    rotate.mutate(s.id, {
      onSuccess: () => {
        setConfirmRotate(false);
        onRotated(`เปลี่ยนรหัส QR สถานี ${s.id} แล้ว พิมพ์ป้ายใหม่ไปติดแทน`);
      },
    });
  }

  return (
    <Dialog open onClose={onClose} title={name}>
      <div style={{ fontSize: 14, color: C.muted, lineHeight: 1.6 }}>
        เกมหลัก {GAME_TH[s.game] ?? s.game} · เกมสำรอง {GAME_TH[s.fallback_game] ?? s.fallback_game}
        {s.force_fallback ? ' (ใช้แทนอยู่)' : ''}
        <br />
        อยู่ตอนนี้ {s.active_now ?? '–'} คน · เช็กอินวันนี้ {s.checkins_today} ครั้ง
      </div>

      <section
        aria-labelledby="st-open"
        style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 12, borderTop: `1px solid ${C.line}` }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <h3 id="st-open" style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 16 }}>
            สถานะ
          </h3>
          <span
            style={{
              fontFamily: HEAD,
              fontWeight: 600,
              fontSize: 12.5,
              padding: '3px 10px',
              borderRadius: 999,
              background: s.active ? C.okBg : C.offBg,
              color: s.active ? C.okFg : C.offFg,
            }}
          >
            {s.active ? 'เปิด' : 'ปิด'}
          </span>
        </div>
        <label
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            fontFamily: HEAD,
            fontWeight: 500,
            fontSize: 13.5,
            color: C.label,
          }}
        >
          {s.active ? 'แจ้งปัญหา / เหตุผลที่ปิด' : 'เหตุผลที่ปิด'}
          <input
            value={reason}
            maxLength={REASON_MAX}
            onChange={(e) => setReason(e.target.value)}
            placeholder="เช่น ซ่อมทางเดิน, คนแน่น"
            style={field}
          />
        </label>
        <p style={{ margin: 0, fontSize: 13.5, color: C.muted }}>
          ปิดสถานี = ผู้เล่นเห็นป้าย &quot;สถานีปิดชั่วคราว&quot; และระบบแนะนำสถานีที่ใกล้ที่สุดแทน
        </p>
        <ErrorLine error={formError} />
        <DialogActions>
          {s.active ? (
            <>
              <button
                type="button"
                disabled={busy || trimmed === (s.closed_reason ?? '')}
                onClick={saveNote}
                style={{ ...btnOutline, opacity: busy || trimmed === (s.closed_reason ?? '') ? 0.5 : 1 }}
              >
                บันทึกข้อความ
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={close}
                style={{ ...btnPrimary, background: C.danger, opacity: busy ? 0.6 : 1 }}
              >
                ปิดสถานีชั่วคราว
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={busy || trimmed === (s.closed_reason ?? '') || !trimmed}
                onClick={saveNote}
                style={{ ...btnOutline, opacity: busy || trimmed === (s.closed_reason ?? '') || !trimmed ? 0.5 : 1 }}
              >
                บันทึกเหตุผล
              </button>
              <button type="button" disabled={busy} onClick={open} style={{ ...btnPrimary, opacity: busy ? 0.6 : 1 }}>
                เปิดสถานี
              </button>
            </>
          )}
        </DialogActions>
      </section>

      {lens ? null : (
        <section
          aria-labelledby="st-qr"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            paddingTop: 12,
            borderTop: `1px solid ${C.line}`,
          }}
        >
          <h3 id="st-qr" style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 16 }}>
            QR สถานี (ถาวร)
          </h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            {qr ? (
              <QrImage value={qr.qr} size={132} alt={`QR เช็กอินสถานี ${s.id}`} dark="#1B3B2B" />
            ) : (
              <div aria-busy={!qrError} style={{ width: 132, height: 132, borderRadius: 8, background: C.bg }} />
            )}
            <div
              style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13.5, color: C.muted, minWidth: 0 }}
            >
              {qrError ? <ErrorLine error={qrError} /> : <span>พิมพ์ครั้งเดียวติดที่โรงเรือน รหัสเปลี่ยนเฉพาะเมื่อกดเปลี่ยนรหัส</span>}
              <Link to={`/admin/stations/qr-print`} style={{ fontFamily: HEAD, fontSize: 14 }}>
                พิมพ์ QR ›
              </Link>
            </div>
          </div>
          {confirmRotate ? (
            <div
              role="group"
              aria-label="ยืนยันเปลี่ยนรหัส"
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                padding: 12,
                borderRadius: 12,
                background: C.offRow,
              }}
            >
              <div style={{ fontSize: 14.5, color: C.label, lineHeight: 1.5 }}>
                เปลี่ยนรหัส QR ของสถานี {s.id} ตอนนี้? ป้ายที่ติดไว้แล้วจะสแกนไม่ได้ทันที ต้องพิมพ์ป้ายใหม่ไปติดแทน
              </div>
              <ErrorLine error={rotate.error ? errorText(rotate.error) : ''} />
              <DialogActions>
                <button type="button" onClick={() => setConfirmRotate(false)} style={btnOutline}>
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={rotate.isPending}
                  onClick={doRotate}
                  style={{ ...btnPrimary, background: C.danger, opacity: rotate.isPending ? 0.6 : 1 }}
                >
                  {rotate.isPending ? 'กำลังเปลี่ยน…' : 'ยืนยันเปลี่ยนรหัส'}
                </button>
              </DialogActions>
            </div>
          ) : (
            <DialogActions>
              <button type="button" onClick={() => setConfirmRotate(true)} style={btnOutline}>
                เปลี่ยนรหัสสถานีนี้
              </button>
            </DialogActions>
          )}
        </section>
      )}

      <DialogActions>
        <button type="button" onClick={onClose} style={btnPrimary}>
          ปิดหน้าต่าง
        </button>
      </DialogActions>
    </Dialog>
  );
}
