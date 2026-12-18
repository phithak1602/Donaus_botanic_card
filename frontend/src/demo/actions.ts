// The "เดโม: …" simulate buttons of each page (lab build + ?demo=1 only, part of the DemoSlotImpl chunk).
// They stand in for what needs a real device or system: QR camera, payment gateway, GPS, camera games,
// shop / staff passwords. The 9 design "ต้นแบบ:" buttons do what the design does (handoff/design/screens/*.dc.html).
// Each uses the page's own handler with a simulated input where the page lends one (DemoSlot api), else navigates.
import type { NavigateFunction } from 'react-router';
import type { InvoiceInfo, OrderKind, OrderView, PayMethod, RawResult } from '@bcq/shared';
import { P, R } from '@/app/paths';
import { setFlow } from '@/app/flow';
import { setFixtureOrderStatus } from '@/api/fixtures/orders';
import { setDemoValue, type DemoApi, type DemoPage } from './bridge';
import { FALLBACK_GAMES } from './entries';

export interface DemoAction {
  label: string;
  run(): unknown;
  /** short label in a grid of small buttons (station numbers) */
  short?: boolean;
}
export interface DemoSection {
  title: string;
  actions: DemoAction[];
}
export interface DemoCtx {
  nav: NavigateFunction;
  api: DemoApi;
}

const SECTIONS: Record<DemoPage, (c: DemoCtx) => DemoSection[]> = {
  scanner: ({ nav, api }) => {
    const a = api as { submit(text: string): void };
    const scan = (label: string, code: string): DemoAction => ({ label, run: () => a.submit(code) });
    return [
      {
        title: 'เดโม: สแกน QR สถานี (ไม่ต้องใช้กล้อง)',
        actions: Array.from({ length: 10 }, (_, i) => ({
          label: String(i + 1),
          short: true,
          run: () => a.submit(`BCQ:S:${i + 1}:demo`),
        })),
      },
      {
        title: 'ต้นแบบ: จำลองผลสแกน',
        actions: [
          scan('ป้ายต้นไม้ (ใบสีทอง)', 'BCQ:P:9'),
          scan('QR ใช้ไม่ได้', 'BAD'),
          scan('สถานีปิด', 'CLOSED'),
          scan('เล่นครบ 3 ครั้งแล้ว', 'REPLAY'),
          scan('รอบหมดอายุ', 'EXPIRED'),
          scan('ไม่มีอินเทอร์เน็ต', 'OFFLINE'),
          scan('เช็กอินหมดเวลา', 'TIMEOUT'),
          { label: 'ไม่พบหน้า', run: () => nav(R.ErrNotFound) },
        ],
      },
      {
        title: 'ต้นแบบ: ข้ามไปวิธีเล่นของสถานี',
        actions: Array.from({ length: 10 }, (_, i) => ({
          label: String(i + 1),
          short: true,
          run: () => nav(P.intro(i + 1)),
        })),
      },
    ];
  },

  login: ({ api }) => {
    const a = api as { signIn(phone: string): Promise<void> };
    return [
      {
        title: 'เดโม: เข้าด้วย PIN ตัวอย่าง',
        actions: [
          { label: 'ใส่ PIN ตัวอย่าง ผู้เล่นใหม่ ▶ เลือกโหมด', run: () => a.signIn('0812340000') },
          { label: 'ต้นแบบ: ถ้าเบอร์นี้มีผู้เล่นหลายคน ▶', run: () => a.signIn('0812344521') },
          { label: 'ผู้เล่นเดิมที่มีรอบวันนี้ ▶ แผนที่', run: () => a.signIn('0812341111') },
        ],
      },
    ];
  },

  register: ({ api }) => {
    const a = api as { fillOtp(): void; skipOtp(): void };
    return [
      {
        title: 'เดโม: PIN ตัวอย่าง',
        actions: [
          { label: 'ใส่ PIN ตัวอย่างทั้งสองช่อง', run: () => a.fillOtp() },
          { label: 'ข้ามการตั้ง PIN (ถือว่ายืนยันเบอร์แล้ว)', run: () => a.skipOtp() },
        ],
      },
    ];
  },

  mode: ({ nav, api }) => {
    const a = api as { level?: 'easy' | 'medium' | 'hard' };
    return [
      {
        title: 'เดโม',
        actions: [
          {
            label: 'ต้นแบบ: จ่ายแบบโรงเรียน ▶',
            run: () => {
              setFlow({ kind: 'school', mode: a.level ?? 'medium', seats: 30 });
              nav(`${R.Payment}?kind=school`);
            },
          },
        ],
      },
    ];
  },

  payment: ({ nav, api }) => {
    const a = api as {
      orderId?: number;
      kind: OrderKind;
      setMethod(m: PayMethod): void;
      setInvoice(v: InvoiceInfo): void;
    };
    const finish = (status: OrderView['status'], to: string) => () => {
      if (a.orderId) setFixtureOrderStatus(a.orderId, status);
      nav(a.orderId ? `${to}?order=${a.orderId}` : to, { replace: true });
    };
    return [
      {
        title: 'เดโม: ระบบชำระเงิน (ไม่ตัดเงินจริง)',
        actions: [
          { label: 'ชำระสำเร็จ ▶', run: finish('paid', R.PaySuccess) },
          { label: 'ต้นแบบ: ถ้าชำระไม่สำเร็จ ▶', run: finish('failed', R.PayFailed) },
          a.kind === 'school'
            ? {
                label: 'โรงเรียน: กรอกใบแจ้งหนี้ตัวอย่าง',
                run: () => {
                  a.setMethod('invoice');
                  a.setInvoice({ org: 'โรงเรียนตัวอย่าง ก', tax_id: '0994000123456', email: 'school@example.org' });
                },
              }
            : { label: 'ไปหน้าจ่ายแบบโรงเรียน (ใบแจ้งหนี้) ▶', run: () => nav(`${R.Payment}?kind=school`) },
        ],
      },
    ];
  },

  join: ({ nav }) => [{ title: 'เดโม', actions: [{ label: 'ต้นแบบ: ถ้ารหัสใช้ไม่ได้ ▶', run: () => nav(R.ErrGroupCode) }] }],

  result: ({ nav }) => [
    { title: 'เดโม', actions: [{ label: 'ต้นแบบ: ถ้าเป็นสถานีสุดท้าย ▶', run: () => nav(R.RunComplete) }] },
  ],

  fallback: ({ nav }) => [
    {
      title: 'ต้นแบบ: เกมสำรองทั้ง 8',
      actions: FALLBACK_GAMES.map(([to, , th]) => ({ label: th, run: () => nav(to) })),
    },
  ],

  play: ({ api }) => {
    const a = api as { finish(raw: RawResult): void; toFallback?: () => void };
    return [
      {
        title: 'เดโม: เกม',
        actions: [
          {
            label: 'จบเกม (ส่งผล) ▶',
            run: () => a.finish({ rawScore: 80, durationMs: 45_000, finishedLevels: 3, livesLeft: 2 }),
          },
          ...(a.toFallback ? [{ label: 'ไม่มีกล้อง/เซนเซอร์ ▶ เกมสำรอง', run: a.toFallback }] : []),
          { label: 'ต้นแบบ: ถ้าเดินระหว่างเล่น ▶', run: () => setDemoValue('play.walking', true) },
          { label: 'หยุดเดินแล้ว', run: () => setDemoValue('play.walking', false) },
        ],
      },
    ];
  },

  duel: ({ nav, api }) => {
    const a = api as { matchId: string | number; leave(): void };
    const end = (label: string, state: string): DemoAction => ({
      label,
      run: () => {
        a.leave(); // the page asks "leave the match?" before any other navigation
        nav(`${P.duelResult(a.matchId)}?state=${state}`, { replace: true });
      },
    });
    return [
      { title: 'เดโม: ดวล', actions: [end('ต้นแบบ: จบ ชนะ', 'win'), end('จบ แพ้', 'lose'), end('จบ เสมอ', 'draw')] },
    ];
  },

  map: () => [
    {
      title: 'เดโม: GPS',
      actions: [1, 2, 3].map((id) => ({
        label: `เดินถึงจุดสำรวจ E${id}`,
        run: () => setDemoValue('explorer.near', { id, at: Date.now() }),
      })),
    },
  ],

  explore: ({ api }) => {
    const a = api as { send(raw: RawResult): Promise<void> };
    const raw: RawResult = { rawScore: 80, durationMs: 40_000, extra: { shots: [0.8, 0.8, 0.8] } };
    const send = (error: string | null) => async () => {
      if (error) sessionStorage.setItem('bcq.fixture.exploreError', error);
      else sessionStorage.removeItem('bcq.fixture.exploreError');
      try {
        await a.send(raw);
      } finally {
        sessionStorage.removeItem('bcq.fixture.exploreError');
      }
    };
    return [
      {
        title: 'เดโม: GPS + กล้อง',
        actions: [
          { label: 'ถ่ายครบ · อยู่ที่จุดสำรวจ ▶', run: send(null) },
          { label: 'ถ่ายครบ · อยู่ไกลเกินไป ▶', run: send('TOO_FAR') },
          { label: 'ถ่ายครบ · ไม่มีสัญญาณ GPS ▶', run: send('GPS_REQUIRED') },
        ],
      },
    ];
  },

  shopLogin: ({ api }) => {
    const a = api as { login(code: string, username: string, password: string): void };
    return [
      {
        title: 'เดโม',
        actions: [{ label: 'เข้าเป็นพนักงานร้าน (ไม่ต้องใช้รหัสผ่าน)', run: () => a.login('SHOP-03', 'mali', 'demo') }],
      },
    ];
  },

  shopScan: ({ api }) => {
    const a = api as { open(text: string): void };
    const scan = (label: string, code: string): DemoAction => ({ label, run: () => a.open(code) });
    return [
      {
        title: 'เดโม: จำลองการสแกน QR ลูกค้า',
        actions: [
          scan('สแกนสำเร็จ · ส่วนลด ▶', 'DEMO1500'),
          scan('สแกนสำเร็จ · ของรางวัล ▶', 'ITEM1300'),
          scan('QR หมดอายุ ▶', 'EXP1RED0'),
          scan('QR ใช้ไปแล้ว ▶', 'USED0000'),
          scan('QR ถูกยกเลิก ▶', 'CANCEL00'),
          scan('สแกนไม่ผ่าน (ไม่ใช่ QR ของเกม)', 'https://example.com/not-a-game-qr'),
        ],
      },
    ];
  },

  adminLogin: ({ api }) => {
    const a = api as { login(username: string, password: string): void };
    return [
      {
        title: 'เดโม: เข้าโดยไม่ต้องใช้รหัสผ่าน',
        actions: [
          { label: 'เข้าเป็นผู้ดูแลระบบ (admin)', run: () => a.login('somying@example.org', 'demo') },
          { label: 'เข้าเป็นพนักงานสวน (staff)', run: () => a.login('staff@example.org', 'demo') },
        ],
      },
    ];
  },
};

export const sectionsFor = (page: DemoPage, c: DemoCtx) => SECTIONS[page](c);
