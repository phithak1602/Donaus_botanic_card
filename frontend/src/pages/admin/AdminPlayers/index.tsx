import { useState, type CSSProperties, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { isApiError } from '@/api/client';
import { phoneDigits } from '@/app/phoneInput';
import type { AdminPinResetResponse, AdminPlayerLookup } from '@bcq/shared';
import { useAdminPinReset, useAdminPlayerLookup } from '@/api/adminPlayers';
import { useReviewBadge } from '@/api/adminFinance';
import { AdminShell, ErrorLine, useSessionExpired } from '../_shared/AdminShell';
import { ConfirmDialog } from '../_shared/Dialog';
import { Toast, useToast } from '../_shared/Toast';
import { C, T, W, thaiDate } from '../_shared/ui';
import {
  Button,
  Card,
  EmptyState,
  Field,
  PageHeader,
  Pill,
  Skeleton,
  TableWrap,
  Th,
  inputStyle,
  cellKey,
  tdStyle,
} from '../_shared/kit';

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Bangkok',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const clock = (iso: string): string => timeFormat.format(new Date(iso));

const bangkokDate = (iso: string): string =>
  thaiDate(new Date(new Date(iso).getTime() + BANGKOK_OFFSET_MS).toISOString().slice(0, 10));

const AGE_TH = { adult: 'ผู้ใหญ่', under15: 'อายุต่ำกว่า 15 ปี' } as const;

const bodyText: CSSProperties = { margin: 0, fontSize: T.md, lineHeight: 1.6, color: C.label };

export default function AdminPlayers() {
  const [params] = useSearchParams();
  return (
    <AdminShell active="players" title="ผู้เล่นและ PIN" reviewCount={useReviewBadge()}>
      <Players key={params.get('phone') ?? ''} />
    </AdminShell>
  );
}

function searchErrorText(error: unknown): string {
  if (isApiError(error, 'PHONE_INVALID')) return 'เบอร์โทรไม่ถูกต้อง ใส่เบอร์มือถือ 10 หลัก';
  return 'ค้นหาไม่สำเร็จ ลองอีกครั้ง';
}

function pinStatus(r: AdminPlayerLookup): { text: string; tone: 'ok' | 'neutral' | 'warn' } {
  if (r.pin === 'locked' && r.locked_until) return { text: `ล็อกถึง ${clock(r.locked_until)} น.`, tone: 'warn' };
  if (r.pin === 'none') return { text: 'ยังไม่มี PIN', tone: 'neutral' };
  return { text: 'มี PIN', tone: 'ok' };
}

function Players() {
  const [params, setParams] = useSearchParams();
  const phone = params.get('phone');
  const [draft, setDraft] = useState(phone ?? '');
  const [asking, setAsking] = useState(false);
  const [issued, setIssued] = useState<AdminPinResetResponse | null>(null);
  const [toast, showToast, clearToast] = useToast();
  const lookup = useAdminPlayerLookup(phone);
  const reset = useAdminPinReset();
  useSessionExpired(lookup.error);

  const data = lookup.data;
  const notFound = isApiError(lookup.error, 'NOT_FOUND');
  const invalid = isApiError(lookup.error, 'PHONE_INVALID');
  const hasPlayers = (data?.players.length ?? 0) > 0;
  const actionLabel = hasPlayers ? 'ออกรหัสชั่วคราว' : 'ล้าง PIN';

  function submit(e: FormEvent) {
    e.preventDefault();
    const next = draft.trim();
    if (!next) return;
    setIssued(null);
    setParams({ phone: next });
  }

  function confirm() {
    if (!phone) return;
    reset.mutate(phone, {
      onSuccess: (r) => {
        setAsking(false);
        if (r.cleared) {
          setIssued(null);
          showToast('ok', 'ล้าง PIN แล้ว');
        } else {
          setIssued(r);
        }
      },
    });
  }

  return (
    <>
      <PageHeader title="ผู้เล่นและ PIN" subtitle="ค้นหาด้วยเบอร์โทร แล้วออกรหัสชั่วคราวให้ผู้เล่นที่ลืม PIN" />

      <Card title="ค้นหาผู้เล่น">
        <form onSubmit={submit} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
          <Field label="เบอร์โทรผู้เล่น" style={{ flex: '1 1 260px', maxWidth: 360 }}>
            <input
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={draft}
              onChange={(e) => setDraft(phoneDigits(e.target.value))}
              style={inputStyle}
            />
          </Field>
          <Button type="submit" variant="primary" busy={lookup.isFetching} style={{ minWidth: 96 }}>
            ค้นหา
          </Button>
        </form>
        <div
          role={invalid ? 'alert' : undefined}
          style={{ minHeight: 23, fontSize: T.sm, fontWeight: W.strong, color: C.danger, lineHeight: 1.6 }}
        >
          {invalid ? searchErrorText(lookup.error) : null}
        </div>
      </Card>

      {phone === null ? (
        <Card>
          <EmptyState title="ยังไม่ได้ค้นหา" hint="ใส่เบอร์โทรของผู้เล่นที่ลืม PIN แล้วกด ค้นหา" />
        </Card>
      ) : lookup.isPending ? (
        <Card>
          <div role="status" aria-label="กำลังค้นหาผู้เล่น" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Skeleton width="40%" height={26} />
            <Skeleton height={24} />
            <Skeleton height={24} />
            <Skeleton width="72%" height={24} />
            <Skeleton width={160} height={44} />
          </div>
        </Card>
      ) : notFound ? (
        <Card>
          <EmptyState title="ไม่พบเบอร์นี้ ตรวจเบอร์อีกครั้ง หรือให้ผู้เล่นสมัครใหม่" />
        </Card>
      ) : lookup.isError && !invalid ? (
        <Card>
          <div role="alert" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: T.sm, fontWeight: W.strong, color: C.danger, lineHeight: 1.6 }}>
              {searchErrorText(lookup.error)}
            </span>
            <Button size="sm" busy={lookup.isFetching} onClick={() => void lookup.refetch()}>
              ลองอีกครั้ง
            </Button>
          </div>
        </Card>
      ) : data ? (
        <Card
          title={`เบอร์ ${data.phone_masked}`}
          actions={<Pill tone={pinStatus(data).tone}>{pinStatus(data).text}</Pill>}
        >
          {hasPlayers ? (
            <TableWrap label="ผู้เล่นบนเบอร์นี้" minWidth={520}>
              <thead>
                <tr>
                  <Th>ชื่อเล่น</Th>
                  <Th>ช่วงอายุ</Th>
                  <Th>วันที่สมัคร</Th>
                  <Th align="right">จำนวนการ์ด</Th>
                </tr>
              </thead>
              <tbody>
                {data.players.map((p) => (
                  <tr key={`${p.nickname}-${p.created_at}`}>
                    <td style={cellKey()}>{p.nickname}</td>
                    <td style={tdStyle()}>{AGE_TH[p.age_group]}</td>
                    <td style={tdStyle()}>{bangkokDate(p.created_at)}</td>
                    <td style={tdStyle('right')}>{p.cards}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          ) : (
            <p style={bodyText}>เบอร์นี้ยังไม่มีผู้เล่น มีเพียง PIN ค้างอยู่ ล้าง PIN เพื่อให้เจ้าของเบอร์สมัครใหม่ได้</p>
          )}
          <div>
            <Button
              variant="primary"
              aria-haspopup="dialog"
              onClick={() => {
                reset.reset();
                setAsking(true);
              }}
            >
              {actionLabel}
            </Button>
          </div>
        </Card>
      ) : null}

      {issued?.temp_code && issued.expires_at ? (
        <Card title="รหัสชั่วคราว">
          <div
            aria-live="polite"
            style={{
              fontSize: 48,
              fontWeight: W.black,
              lineHeight: 1.6,
              color: C.ink,
              fontVariantNumeric: 'tabular-nums',
              letterSpacing: 0,
            }}
          >
            {issued.temp_code}
          </div>
          <p style={{ ...bodyText, fontWeight: W.strong }}>ใช้ได้ถึง {clock(issued.expires_at)} น.</p>
          <p style={bodyText}>ให้ผู้เล่นใส่รหัสนี้ในช่อง PIN ที่หน้าเข้าสู่ระบบ แล้วตั้ง PIN ใหม่</p>
          <p style={{ ...bodyText, fontSize: T.sm, color: C.muted }}>รหัสนี้แสดงครั้งเดียว ปิดหน้านี้แล้วดูซ้ำไม่ได้</p>
        </Card>
      ) : null}

      {data ? (
        <ConfirmDialog
          open={asking}
          title={`${actionLabel}ของเบอร์ ${data.phone_masked}?`}
          body={
            hasPlayers
              ? `PIN เดิมของเบอร์ ${data.phone_masked} จะใช้ไม่ได้ ผู้เล่นทุกคนบนเบอร์นี้ต้องใช้รหัสชั่วคราวเพื่อตั้ง PIN ใหม่ รหัสใช้ได้ 15 นาที`
              : `PIN ของเบอร์ ${data.phone_masked} จะถูกลบ เจ้าของเบอร์สมัครใหม่ได้`
          }
          confirmLabel={actionLabel}
          busy={reset.isPending}
          error={reset.error ? <ErrorLine error={reset.error} /> : null}
          onClose={() => setAsking(false)}
          onConfirm={confirm}
        />
      ) : null}
      <Toast msg={toast} onClose={clearToast} />
    </>
  );
}
