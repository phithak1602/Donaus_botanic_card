import { useCallback, useEffect } from 'react';
import GuideTour, { markTourSeen, tourSeen, type TourStep, type TourTheme } from '@/components/GuideTour';
import { FIXTURE_MODE, VISUAL_MODE } from '@/app/env';
import { C, RADIUS, SANS, T, W } from './ui';

export const adminTourKey = (staffId: number) => `bcq.tour.admin.v1:${staffId}`;

const THEME: TourTheme = {
  font: SANS,
  ink: C.ink,
  muted: C.muted,
  surface: C.card,
  accent: C.green,
  accentText: C.white,
  line: C.field,
  scrim: 'rgba(15, 23, 42, 0.6)',
  ring: C.focus,
  radius: RADIUS.md,
  border: `1px solid ${C.line}`,
  shadow: '0 10px 30px rgba(15, 23, 42, 0.25)',
  buttonRadius: RADIUS.sm,
  buttonHeight: 44,
  titleSize: T.lg,
  bodySize: T.md,
  weight: W.strong,
  titleWeight: W.black,
  prefer: ['right', 'below', 'above', 'left'],
  className: 'admin-tour-root',
};

const STEPS: TourStep[] = [
  { target: 'menu-dashboard', title: 'ภาพรวม', body: 'ยอดผู้เล่นวันนี้ รายได้ และคนที่กำลังเล่นอยู่ที่แต่ละสถานี ดูได้ที่หน้านี้' },
  {
    target: 'menu-cards',
    title: 'การ์ดและฤดูกาล',
    body: 'แก้ข้อมูลการ์ดพืชของฤดูกาล ตรวจคำแปลอังกฤษและจีน แล้วอนุมัติก่อนการ์ดขึ้นในเกม',
  },
  { target: 'menu-stations', title: 'สถานีและ QR', body: 'เปิดปิดโรงเรือน เลือกเกมของแต่ละจุด ตั้งพิกัด และพิมพ์ป้าย QR' },
  { target: 'menu-shops', title: 'ร้านค้า', body: 'เพิ่มร้านในสวน แก้ข้อมูลร้าน และตั้งรหัสให้พนักงานร้านที่รับส่วนลด' },
  { target: 'menu-finance', title: 'การเงินและผู้เล่น', body: 'ยอดขาย รายการรอคืนเงิน และค้นหาผู้เล่นเมื่อมีคนมาขอความช่วยเหลือ' },
  { target: 'menu-review', title: 'ตรวจสอบ', body: 'ผลเกมที่ระบบสงสัยจะรอให้คนตรวจที่นี่ ตัวเลขสีแดงข้างเมนูคือจำนวนที่ค้างอยู่' },
  { target: 'menu-settings', title: 'ตั้งค่าเกม', body: 'แต้ม GP ของรางวัล ความยากของมินิเกม และภาษา ทุกการแก้ไขมีประวัติย้อนดูได้' },
  { target: 'admin-account', title: 'บัญชีของคุณ', body: 'ชื่อและสิทธิ์ของบัญชีนี้ ปุ่มออกจากระบบอยู่ตรงนี้ทุกหน้า' },
  { target: 'admin-tour', title: 'ดูคำแนะนำนี้อีกครั้ง', body: 'กดปุ่มนี้เมื่อไรก็ได้ เพื่อเปิดคำแนะนำการใช้งานนี้ซ้ำ' },
];

const LABELS = {
  next: 'ถัดไป',
  back: 'ย้อนกลับ',
  skip: 'ข้าม',
  done: 'เริ่มใช้งาน',
  stepOf: (n: number, total: number) => `ขั้น ${n} จาก ${total}`,
};

interface AdminTourProps {
  staffId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function AdminTour({ staffId, open, onOpenChange }: AdminTourProps) {
  useEffect(() => {
    if (!FIXTURE_MODE && !VISUAL_MODE && !tourSeen(adminTourKey(staffId))) onOpenChange(true);
  }, [staffId, onOpenChange]);

  const close = useCallback(() => {
    markTourSeen(adminTourKey(staffId));
    onOpenChange(false);
  }, [staffId, onOpenChange]);

  return <GuideTour steps={STEPS} open={open} onClose={close} theme={THEME} labels={LABELS} />;
}
