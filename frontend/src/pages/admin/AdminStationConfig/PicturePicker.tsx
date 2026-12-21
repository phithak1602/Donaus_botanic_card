import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { STATION_PICTURES } from '@bcq/shared';
import type { StationPicture } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { isApiError } from '@/api/client';
import { useUploadStationImage } from '@/api/stationContent';
import { C, POP_SHADOW, RADIUS, T, errorText } from '../_shared/ui';
import { Button } from '../_shared/kit';
import { useLayer } from '../_shared/kit/useLayer';
import { pictureSrc } from '../../player/Station/stationContent';
import type { Notify } from './ConfigForm';

export interface PicturePickerProps {
  stationId: number;
  label: string;
  value: string;
  tour?: string;
  disabled: boolean;
  onPick: (img: string) => void;
  notify: Notify;
}

const PICTURE_TH: Record<StationPicture, string> = {
  fly: 'แมลงวัน',
  ant: 'มด',
  bee: 'ผึ้ง',
  worm: 'หนอน',
  bfly_orange: 'ผีเสื้อสีส้ม',
  bfly_blue: 'ผีเสื้อสีฟ้า',
  bfly_pink: 'ผีเสื้อสีชมพู',
  bfly_yellow: 'ผีเสื้อสีเหลือง',
  frog: 'กบ',
  pitcher: 'หม้อข้าวหม้อแกงลิง',
  horsetail: 'หญ้าหางม้า',
  leaf: 'ใบไม้',
  fern: 'เฟิน',
  orchid: 'กล้วยไม้',
  bromeliad: 'สับปะรดสี',
  cactus: 'กระบองเพชร',
  lilypad: 'ใบบัว',
  thanaka: 'ทานาคา',
  boll_open: 'ฝ้ายแตกปุย',
  boll_closed: 'ฝักฝ้ายสีเขียว',
  rainleaf: 'หยดน้ำบนใบ',
  rock: 'ก้อนหิน',
  grasstree: 'หญ้าต้น',
  weed: 'วัชพืช',
  magnifier: 'แว่นขยาย',
  camera: 'กล้อง',
  stopwatch: 'นาฬิกาจับเวลา',
  sparkle: 'ประกาย',
  pipe_corner: 'ท่อน้ำ',
  basket: 'ตะกร้า',
  bg_lily: 'บัวในบ่อ',
  mascot_bua: 'น้องบัว',
};

const ACCEPT = 'image/jpeg,image/png,image/webp';
const MAX_MB = 5;
const tile: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 0,
  border: 0,
  borderRadius: RADIUS.md,
  background: C.fill,
  cursor: 'pointer',
};

function uploadError(e: unknown): string {
  if (isApiError(e, 'IMAGE_INVALID')) return 'เปิดไฟล์นี้ไม่ได้ ใช้ไฟล์ JPG, PNG หรือ WebP';
  if (isApiError(e, 'TOO_LARGE')) return `ไฟล์ใหญ่เกินไป ใช้ไฟล์ไม่เกิน ${MAX_MB} MB`;
  return errorText(e);
}

export default function PicturePicker({ stationId, label, value, tour, disabled, onPick, notify }: PicturePickerProps) {
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const shown = useRef(false);
  const upload = useUploadStationImage(stationId);
  const close = useCallback(() => setOpen(false), []);
  const { opener, layer, host, placed, style, refocus } = useLayer({ open, onClose: close, align: 'start' });

  useEffect(() => {
    shown.current = open;
  }, [open]);

  useEffect(() => {
    if (!open || !placed) return;
    const at = layer.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    (at ?? layer.current?.querySelector<HTMLElement>('button'))?.focus({ preventScroll: !at });
  }, [open, placed, layer]);

  function pick(img: string) {
    onPick(img);
    if (!shown.current) return;
    refocus();
    close();
  }

  async function send(picked: File) {
    if (picked.size > MAX_MB * 1024 * 1024) {
      setProblem(`ไฟล์ใหญ่เกินไป ใช้ไฟล์ไม่เกิน ${MAX_MB} MB`);
      return;
    }
    setProblem('');
    try {
      pick((await upload.mutateAsync(picked)).url);
    } catch (e) {
      if (shown.current) setProblem(uploadError(e));
      else notify('err', `${label} ไม่สำเร็จ ${uploadError(e)}`);
    }
  }

  return (
    <>
      <button
        ref={opener}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-tour={tour}
        disabled={disabled}
        onClick={() => {
          setProblem('');
          setOpen((v) => !v);
        }}
        style={{ ...tile, flex: 'none', width: 56, height: 56 }}
      >
        <img src={pictureSrc(value)} alt="" width={40} height={40} style={{ objectFit: 'contain', display: 'block' }} />
      </button>
      {open
        ? createPortal(
            <div
              ref={layer}
              role="dialog"
              aria-label={label}
              className="admin-layer"
              onKeyDown={(e) => {
                if (e.key !== 'Escape') return;
                e.preventDefault();
                e.stopPropagation();
                refocus();
                close();
              }}
              style={{ ...style, width: 276, padding: 12, boxShadow: POP_SHADOW }}
            >
              <div
                role="group"
                aria-label="เลือกภาพ"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(5, 44px)',
                  gap: 8,
                  maxHeight: 260,
                  overflowY: 'auto',
                  padding: 3,
                  margin: -3,
                }}
              >
                {STATION_PICTURES.map((p) => {
                  const on = p === value;
                  return (
                    <button
                      key={p}
                      type="button"
                      aria-label={PICTURE_TH[p]}
                      title={PICTURE_TH[p]}
                      aria-pressed={on}
                      onClick={() => pick(p)}
                      style={{
                        ...tile,
                        width: 44,
                        height: 44,
                        background: on ? C.okBg : C.fill,
                        boxShadow: on ? `inset 0 0 0 2px ${C.green}` : 'none',
                      }}
                    >
                      <img
                        src={IMG[p]}
                        alt=""
                        width={32}
                        height={32}
                        loading="lazy"
                        style={{ objectFit: 'contain', display: 'block' }}
                      />
                    </button>
                  );
                })}
              </div>
              <Button
                busy={upload.isPending}
                disabled={upload.isPending}
                onClick={() => file.current?.click()}
                style={{ width: '100%', marginTop: 12 }}
              >
                อัปโหลดภาพใหม่
              </Button>
              <input
                ref={file}
                type="file"
                accept={ACCEPT}
                aria-label="ไฟล์ภาพ"
                hidden
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  e.target.value = '';
                  if (picked) void send(picked);
                }}
              />
              <div
                role={problem ? 'alert' : undefined}
                style={{
                  minHeight: 46,
                  marginTop: 4,
                  fontSize: T.sm,
                  lineHeight: '23px',
                  color: problem ? C.danger : C.muted,
                }}
              >
                {problem || `JPG, PNG หรือ WebP ไม่เกิน ${MAX_MB} MB ภาพสี่เหลี่ยมจัตุรัสดูดีที่สุด`}
              </div>
            </div>,
            host(),
          )
        : null}
    </>
  );
}
