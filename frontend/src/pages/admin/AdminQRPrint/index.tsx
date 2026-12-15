// AdminQRPrint (/admin/stations/qr-print) design: handoff/design/screens/AdminQRPrint.dc.html (docs/02, docs/08).
// A4 sheet (794 × 1123 px = 210 × 297 mm) of the station QR codes, 10 per page in 2 columns, to cut out and stick at
// the stations for good: the codes are fixed (owner, 2026-12-08), they change only when staff press "เปลี่ยนรหัส QR".
// The print button and back link are screen-only (@media print hides them).
// The QR text itself (BCQ:S:<id>:<sig>) comes from the server.
import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { QrPrintRow } from '@bcq/shared';
import { useQrPrint } from '@/api/walk';
import { useQrPrinted } from '@/api/adminFinance';
import { QrImage } from '@/components/QrImage';
import { RequireStaff, useSessionExpired } from '../_shared/AdminShell';
import { C, HEAD, RADIUS, SANS, T, W } from '../_shared/ui';
import { Button, EmptyState, LoadError, Skeleton, buttonStyle } from '../_shared/kit';

const PER_PAGE = 10;

const cardBox: CSSProperties = {
  border: '2px dashed #9DB39F',
  borderRadius: RADIUS.lg,
  padding: 12,
  display: 'flex',
  alignItems: 'center',
  gap: 14,
};

const PRINT_CSS = `
@page { size: A4; margin: 0; }
@media print {
  html, body, body.staff { background: #FFFFFF !important; }
  .qr-noprint { display: none !important; }
  .qr-sheet { width: 210mm !important; height: 297mm !important; min-height: 0 !important; margin: 0 !important; box-shadow: none !important; overflow: hidden; break-after: page; page-break-after: always; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .qr-sheet:last-child { break-after: auto; page-break-after: auto; }
  .qr-card { break-inside: avoid; page-break-inside: avoid; }
}
`;

export default function AdminQRPrint() {
  return <RequireStaff>{() => <QrPrint />}</RequireStaff>;
}

function QrPrint() {
  const codes = useQrPrint();
  useSessionExpired(codes.error);

  useEffect(() => {
    const prev = document.title;
    document.title = 'พิมพ์ QR สถานี Botanic Card Quest';
    return () => {
      document.title = prev;
    };
  }, []);

  const toolbar = (
    <div className="qr-noprint" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <Button variant="primary" size="sm" onClick={() => window.print()}>
        พิมพ์
      </Button>
      <Link to="/admin/stations" style={buttonStyle('ghost', 'sm')}>
        ‹ กลับ
      </Link>
    </div>
  );

  return <Sheets q={codes} toolbar={toolbar} />;
}

interface PrintQuery {
  data: QrPrintRow[] | undefined;
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
  error: unknown;
  refetch: () => unknown;
}

function Sheets({ q, toolbar }: { q: PrintQuery; toolbar: ReactNode }) {
  const rows = q.data ?? [];
  // audit row "qr_print" when the sheet is printed (print button or the browser's own print), not on viewing
  const { mutate: markPrinted } = useQrPrinted();
  const ready = rows.length > 0;
  useEffect(() => {
    if (!ready) return;
    const onPrint = () => markPrinted();
    window.addEventListener('beforeprint', onPrint);
    return () => window.removeEventListener('beforeprint', onPrint);
  }, [ready, markPrinted]);
  const pages: QrPrintRow[][] = [];
  for (let i = 0; i < rows.length; i += PER_PAGE) pages.push(rows.slice(i, i + PER_PAGE));
  if (!pages.length) pages.push([]);

  return (
    <>
      <style>{PRINT_CSS}</style>
      {pages.map((cards, p) => (
        <div
          key={p}
          className="qr-sheet"
          style={{
            width: 794,
            minHeight: 1123,
            boxSizing: 'border-box',
            margin: '0 auto',
            background: C.card,
            fontFamily: SANS,
            color: C.ink,
            padding: '40px 44px',
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              gap: 12,
              borderBottom: `2px solid ${C.ink}`,
              paddingBottom: 10,
            }}
          >
            <div>
              <h1 style={{ margin: 0, fontFamily: HEAD, fontWeight: W.strong, fontSize: 22, lineHeight: '35px' }}>
                QR เช็กอินสถานี
              </h1>
              <div style={{ fontSize: T.xs, lineHeight: '22px', color: C.muted }}>
                ใช้ได้ถาวร ตัดแล้วติดที่แต่ละโรงเรือน (ควรเคลือบกันน้ำ)
              </div>
            </div>
            {p === 0 ? toolbar : null}
          </div>
          {p === 0 && q.isError ? (
            <div className="qr-noprint">
              <LoadError error={q.error} onRetry={() => q.refetch()} retrying={q.isFetching} />
            </div>
          ) : null}
          {p === 0 && !q.isPending && !q.isError && rows.length === 0 ? (
            <div className="qr-noprint">
              <EmptyState
                title="ยังไม่มี QR สถานีให้พิมพ์"
                hint="QR มาจากรายการสถานีในระบบ ตรวจรายการที่หน้าสถานีและ QR แล้วกลับมาพิมพ์อีกครั้ง"
                action={
                  <Link to="/admin/stations" style={buttonStyle('secondary', 'sm')}>
                    ไปหน้าสถานีและ QR
                  </Link>
                }
              />
            </div>
          ) : null}
          <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr', gridAutoRows: '1fr', gap: 14 }}>
            {p === 0 && q.isPending
              ? Array.from({ length: PER_PAGE }, (_, i) => (
                  <div
                    key={i}
                    role={i === 0 ? 'status' : undefined}
                    aria-label={i === 0 ? 'กำลังโหลด QR สถานี' : undefined}
                    className="qr-card qr-noprint"
                    style={{ ...cardBox, borderColor: C.line }}
                  >
                    <Skeleton width={120} height={120} />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                      <Skeleton width="70%" height={30} />
                      <Skeleton width="55%" height={16} />
                      <Skeleton width="45%" height={13} />
                    </div>
                  </div>
                ))
              : null}
            {cards.map((c) => (
              <div key={c.station_id} className="qr-card" style={cardBox}>
                <div data-visual-mask style={{ flex: 'none' }}>
                  <QrImage value={c.qr} size={120} alt={`QR สถานี ${c.station_id}`} dark={C.ink} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontFamily: HEAD, fontWeight: W.strong, fontSize: 30, lineHeight: 1 }}>
                    สถานี {c.station_id}
                  </span>
                  <span style={{ fontFamily: HEAD, fontWeight: W.strong, fontSize: T.md }}>โรงเรือน{c.name.th ?? ''}</span>
                  <span style={{ fontSize: T.xs, lineHeight: 1.6, color: C.muted }}>
                    สแกนในแอปเพื่อเช็กอิน
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
