// One station: open/close (with the note players and staff see), today's QR code and emergency rotation.
// Opened from the status pill of a row in AdminStations.
import { useState } from 'react';
import { Link } from 'react-router';
import type { AdminStationRow, GameId, QrPrintRow } from '@bcq/shared';
import { QrImage } from '@/components/QrImage';
import { useRotateQr } from '@/api/walk';
import { Dialog, DialogActions } from '../_shared/Dialog';
import { ErrorLine } from '../_shared/AdminShell';
import { C, GAME_TH, RADIUS, T, W, errorText, isLens, stationLabel } from '../_shared/ui';
import { Button, Field, Pill, Skeleton, buttonStyle, inputStyle } from '../_shared/kit';

const REASON_MAX = 160;

export function StationDialog({
  station: s,
  fallback,
  qr,
  qrError,
  busy,
  onPatch,
  onClose,
  onRotated,
}: {
  station: AdminStationRow;
  fallback?: GameId | null;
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
  const name = lens ? `◇ ${GAME_TH.explorer_lens}` : `สถานี ${s.id} โรงเรือน${s.name.th ?? ''}`;
  const trimmed = reason.trim();
  const fb = fallback === undefined ? s.fallback_game : fallback;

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
      <div style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6, fontVariantNumeric: 'tabular-nums' }}>
        เกมหลัก {GAME_TH[s.game] ?? s.game} เกมสำรอง {fb ? GAME_TH[fb] : 'ไม่มี'}
        {s.force_fallback ? ' (ใช้แทนอยู่)' : ''}
        <br />
        อยู่ตอนนี้ {s.active_now ?? '–'} คน เช็กอินวันนี้ {s.checkins_today} ครั้ง
      </div>

      <section
        aria-labelledby="st-open"
        style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 12, borderTop: `1px solid ${C.line}` }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <h3 id="st-open" style={{ margin: 0, fontWeight: W.strong, fontSize: T.md, lineHeight: 1.6 }}>
            สถานะ
          </h3>
          <Pill tone={s.active ? 'ok' : 'danger'}>{s.active ? 'เปิด' : 'ปิด'}</Pill>
        </div>
        <Field
          label={s.active ? 'แจ้งปัญหา / เหตุผลที่ปิด' : 'เหตุผลที่ปิด'}
          hint={<>ปิดสถานี = ผู้เล่นเห็นป้าย &quot;สถานีปิดชั่วคราว&quot; และระบบแนะนำสถานีที่ใกล้ที่สุดแทน</>}
          error={formError}
          reserveError
        >
          <input
            value={reason}
            maxLength={REASON_MAX}
            onChange={(e) => setReason(e.target.value)}
            placeholder="เช่น ซ่อมทางเดิน, คนแน่น"
            aria-invalid={formError ? true : undefined}
            style={formError ? { ...inputStyle, borderColor: C.danger } : inputStyle}
          />
        </Field>
        <DialogActions>
          {s.active ? (
            <>
              <Button disabled={busy || trimmed === (s.closed_reason ?? '')} onClick={saveNote}>
                บันทึกข้อความ
              </Button>
              <Button variant="danger" busy={busy} onClick={close}>
                ปิดสถานีชั่วคราว
              </Button>
            </>
          ) : (
            <>
              <Button disabled={busy || trimmed === (s.closed_reason ?? '') || !trimmed} onClick={saveNote}>
                บันทึกเหตุผล
              </Button>
              <Button variant="primary" busy={busy} onClick={open}>
                เปิดสถานี
              </Button>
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
          <h3 id="st-qr" style={{ margin: 0, fontWeight: W.strong, fontSize: T.md, lineHeight: 1.6 }}>
            QR สถานี (ถาวร)
          </h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            {qr ? (
              <QrImage value={qr.qr} size={132} alt={`QR เช็กอินสถานี ${s.id}`} dark={C.ink} />
            ) : qrError ? (
              <div style={{ flex: 'none', width: 132, height: 132, borderRadius: RADIUS.sm, background: C.subtle }} />
            ) : (
              <div aria-busy style={{ flex: 'none' }}>
                <Skeleton width={132} height={132} />
              </div>
            )}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                fontSize: T.sm,
                lineHeight: 1.6,
                color: C.muted,
                minWidth: 0,
              }}
            >
              {qrError ? <ErrorLine error={qrError} /> : <span>พิมพ์ครั้งเดียวติดที่โรงเรือน รหัสเปลี่ยนเฉพาะเมื่อกดเปลี่ยนรหัส</span>}
              <Link
                to={`/admin/stations/qr-print`}
                style={{ ...buttonStyle('ghost', 'sm'), alignSelf: 'flex-start', padding: 0 }}
              >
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
                paddingTop: 12,
                borderTop: `1px solid ${C.line}`,
              }}
            >
              <div style={{ fontSize: T.sm, color: C.label, lineHeight: 1.6 }}>
                เปลี่ยนรหัส QR ของสถานี {s.id} ตอนนี้? ป้ายที่ติดไว้แล้วจะสแกนไม่ได้ทันที ต้องพิมพ์ป้ายใหม่ไปติดแทน
              </div>
              <div
                role={rotate.error ? 'alert' : undefined}
                style={{ minHeight: 22, fontSize: T.sm, fontWeight: W.strong, lineHeight: 1.6, color: C.danger }}
              >
                {rotate.error ? errorText(rotate.error) : ''}
              </div>
              <DialogActions>
                <Button onClick={() => setConfirmRotate(false)}>ยกเลิก</Button>
                <Button variant="danger" busy={rotate.isPending} onClick={doRotate}>
                  ยืนยันเปลี่ยนรหัส
                </Button>
              </DialogActions>
            </div>
          ) : (
            <DialogActions>
              <Button onClick={() => setConfirmRotate(true)}>เปลี่ยนรหัสสถานีนี้</Button>
            </DialogActions>
          )}
        </section>
      )}

      <DialogActions>
        <Button variant="primary" onClick={onClose}>
          ปิดหน้าต่าง
        </Button>
      </DialogActions>
    </Dialog>
  );
}
