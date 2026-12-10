// Form state shown by design/screens/Register.dc.html (_vals: OTP 4 8 1 typed, under 15, all boxes ticked).
// Used only in ?fixture=design mode so the page can be compared with the design screenshot.
import type { AgeGroup } from '@bcq/shared';

export const DESIGN_SAMPLE = {
  nickname: 'นักสำรวจใบไม้',
  groupName: { team: 'ทีมใบไม้ซ่า', school: 'โรงเรียนตัวอย่าง ก' },
  phone: '081-234-5678',
  otp: ['4', '8', '1', '', '', ''],
  resendIn: 42,
  age: 'under15' as AgeGroup,
};
