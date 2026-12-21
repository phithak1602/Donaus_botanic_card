// Every page of the app for the demo navigator, with sample ids the fixtures answer (frontend/src/api/fixtures).
// Lab build only (imported by DemoRoot, a lazy chunk). Thai labels: this is the owner's tool, not player UI.
import { P } from '@/app/paths';

export interface DemoEntry {
  label: string;
  to: string;
  /** design file name(s), shown small and searchable */
  design?: string;
  /** router state handed to the page */
  state?: unknown;
}
export interface DemoGroup {
  title: string;
  entries: DemoEntry[];
}

const GAMES: [station: number, game: string, th: string][] = [
  [1, 'G1Pitcher', 'หม้อข้าวหม้อแกงลิงจับแมลง'],
  [2, 'G2LeafSeeker', 'ตามหาใบไม้'],
  [3, 'G3CottonCatch', 'เก็บปุยฝ้าย'],
  [4, 'G4FolkSwipe', 'ปัดสมุนไพร'],
  [5, 'G5Pipes', 'ต่อท่อน้ำสับปะรดสี'],
  [6, 'G6LotusPuzzle', 'จิ๊กซอว์บัว'],
  [7, 'G7RootMaze', 'รากหาน้ำ'],
  [8, 'GameAR', 'ป่าดิบชื้น AR (กล้อง)'],
  [9, 'GamePollinator', 'ผึ้งผสมเกสรกล้วยไม้'],
  [10, 'G10Butterfly', 'ถ่ายภาพผีเสื้อ AR (กล้อง)'],
];

/** fallback game → a station that uses it (fixtures/walk.ts); fb_lotusload is not any station's fallback: Game Lab */
export const FALLBACK_GAMES: [to: string, design: string, th: string][] = [
  [P.play(1, true), 'FBQuiz', 'ตอบคำถาม (สถานี 1)'],
  [P.play(2, true), 'FBSpotDiff', 'จับผิดภาพ (สถานี 2)'],
  [P.play(4, true), 'FBPlantHome', 'พาต้นไม้กลับบ้าน (สถานี 4)'],
  [P.play(7, true), 'FBCamWater', 'รดน้ำกระบองเพชร (สถานี 7)'],
  [P.play(8, true), 'FBRainforest', 'หาของในป่าดิบชื้น (สถานี 8)'],
  [P.play(9, true), 'FBOrchidMatch', 'จับคู่กล้วยไม้ (สถานี 9)'],
  [P.play(10, true), 'FBFrog', 'กบกระโดดใบบัว (สถานี 10)'],
  ['/lab/fb_lotusload?mode=medium', 'FBLotusLoad', 'บัวกระด้งรับน้ำหนัก (Game Lab)'],
];

export const DEMO_GROUPS: DemoGroup[] = [
  {
    title: 'เริ่มเกม',
    entries: [
      { label: 'หน้าแรก', to: '/', design: 'Main' },
      { label: 'เข้าสู่ระบบ (เบอร์ + OTP)', to: '/login', design: 'Login' },
      { label: 'เลือกผู้เล่น (เบอร์เดียวหลายคน)', to: '/login/pick', design: 'LoginPick' },
      { label: 'เลือกโหมด', to: '/start/mode', design: 'Mode' },
      { label: 'สมัคร · เดี่ยว', to: '/start/register?mode=solo', design: 'Register' },
      { label: 'สมัคร · ทีม', to: '/start/register?mode=team', design: 'Register' },
      { label: 'สมัคร · โรงเรียน', to: '/start/register?mode=school', design: 'Register' },
      { label: 'ชำระเงิน · เดี่ยว', to: '/start/pay?kind=solo', design: 'Payment' },
      { label: 'ชำระเงิน · ทีม', to: '/start/pay?kind=team', design: 'Payment' },
      { label: 'ชำระเงิน · โรงเรียน (ใบแจ้งหนี้)', to: '/start/pay?kind=school', design: 'PaySchool' },
      { label: 'ชำระสำเร็จ + เชิญเพื่อน', to: '/start/pay/success', design: 'PaySuccess' },
      { label: 'ชำระไม่สำเร็จ', to: '/start/pay/failed', design: 'PayFailed' },
      { label: 'เข้าร่วมกลุ่มด้วยรหัส', to: '/join?code=4K7Q2M', design: 'JoinGroup' },
      { label: 'หัวหน้ากลุ่ม (QR เชิญ)', to: P.group(1), design: 'GroupHost' },
      { label: 'วิธีเล่น', to: '/tutorial', design: 'Tutorial' },
      { label: 'ขอสิทธิ์กล้อง/ตำแหน่ง', to: '/permissions', design: 'Permissions' },
      { label: 'โหลดข้อมูลก่อนเล่น (popup บนแผนที่)', to: '/map?preload=1', design: 'Preload' },
    ],
  },
  {
    title: 'เดินสำรวจ + สถานี',
    entries: [
      { label: 'แผนที่', to: '/map', design: 'MapScreen' },
      { label: 'แจ้งเตือนจุดสำรวจใกล้ตัว', to: '/map?explorer=1', design: 'ExplorerAlert' },
      { label: 'สแกน QR', to: '/scan', design: 'Scanner' },
      { label: 'สถานี 5 (หลังสแกน)', to: P.station(5), design: 'Station' },
      { label: 'สถานี 9', to: P.station(9), design: 'Station' },
      { label: 'วิธีเล่นของสถานี 5', to: P.intro(5), design: 'GameIntro Intro05' },
      { label: 'วิธีเล่นของสถานี 9', to: P.intro(9), design: 'GameIntro Intro09' },
      { label: 'ผลการเล่น (ได้การ์ด)', to: P.result(9), design: 'Result' },
      { label: 'แจ้งใช้เกมสำรอง (ไม่มีกล้อง)', to: P.fallback(8), design: 'FallbackNotice', state: { reason: 'camera' } },
      { label: 'สแกนป้ายต้นไม้', to: P.sign(9), design: 'SignScan' },
      { label: 'จุดสำรวจ E1 (แว่นขยาย)', to: P.explore(1), design: 'ExplorerAR' },
      { label: 'จบรอบ (ครบ 10 สถานี)', to: '/run/complete', design: 'RunComplete' },
      { label: 'ถ่ายรูป AR กับน้องพฤกษ์', to: '/run/photo', design: 'ARPhoto' },
    ],
  },
  {
    title: 'เกม 10 สถานี + เกมสำรอง',
    entries: [
      ...GAMES.map(([n, design, th]) => ({ label: `สถานี ${n} · ${th}`, to: P.play(n), design })),
      ...FALLBACK_GAMES.map(([to, design, th]) => ({ label: `เกมสำรอง · ${th}`, to, design })),
      { label: 'หยุดเกมชั่วคราว', to: '/lab/design/GamePause', design: 'GamePause' },
      { label: 'หยุดเกมเพราะเดิน', to: '/lab/design/GamePauseWalk', design: 'GamePauseWalk' },
      { label: 'หมดเวลา', to: '/lab/design/GameTimeUp', design: 'GameTimeUp' },
    ],
  },
  {
    title: 'การ์ด',
    entries: [
      { label: 'สมุดการ์ด', to: '/cards', design: 'Collection' },
      { label: 'รายละเอียดการ์ด', to: P.card(7), design: 'CardDetail' },
      { label: 'คำถามโบนัส', to: P.quiz(9), design: 'BonusQuiz' },
    ],
  },
  {
    title: 'รางวัล + ร้าน',
    entries: [
      { label: 'แลกรางวัล', to: '/rewards', design: 'Rewards' },
      { label: 'ร้านที่ร่วมรายการ', to: '/rewards/shops', design: 'ShopList' },
      {
        label: 'QR ส่วนลด (ให้ร้านสแกน)',
        to: P.redeem('K7Q2M4XPdesign0sample0token0for0visual0test'),
        design: 'RedeemQR',
      },
      { label: 'ประวัติแต้ม GP', to: '/rewards/history', design: 'GPHistory' },
    ],
  },
  {
    title: 'อันดับ',
    entries: [{ label: 'อันดับ', to: '/leaderboard', design: 'Leaderboard' }],
  },
  {
    title: 'ดวล',
    entries: [
      { label: 'ล็อบบี้ดวลการ์ด', to: '/duel', design: 'DuelLobby' },
      { label: 'ประวัติการดวล', to: '/duel/history', design: 'DuelHistory' },
      { label: 'อันดับการดวล', to: '/duel/ranking', design: 'Leaderboard' },
      { label: 'ระดับของฉัน', to: '/duel/rank', design: 'Leaderboard' },
      { label: 'สร้างห้อง', to: '/duel/room?tab=create', design: 'DuelRoom' },
      { label: 'เข้าห้องด้วยรหัส', to: '/duel/room?tab=join', design: 'DuelRoom' },
      { label: 'จัดเด็ค', to: '/duel/deck', design: 'DeckBuilder' },
      { label: 'กำลังหาคู่', to: '/duel/match?state=searching', design: 'DuelMatching' },
      { label: 'หาคู่ไม่เจอ (เสนอบอท)', to: '/duel/match?state=timeout', design: 'DuelMatching' },
      { label: 'ดวลจริง (คู่จำลองเล่นเอง)', to: P.duel(7), design: 'DuelPick DuelReveal DuelArena' },
      { label: 'เลือกการ์ด', to: `${P.duel(7)}?state=pick`, design: 'DuelPick' },
      { label: 'เปิดการ์ด 3-2-1', to: `${P.duel(7)}?state=reveal`, design: 'DuelReveal' },
      { label: 'สนามดวล', to: `${P.duel(7)}?state=arena`, design: 'DuelArena' },
      { label: 'ต่อเวลา (sudden death)', to: `${P.duel(7)}?state=sudden`, design: 'DuelSuddenDeath' },
      { label: 'ผลดวล · ชนะ', to: `${P.duelResult(7)}?state=win`, design: 'DuelResult' },
      { label: 'ผลดวล · แพ้', to: `${P.duelResult(7)}?state=lose`, design: 'DuelLose' },
      { label: 'ผลดวล · เสมอ', to: `${P.duelResult(7)}?state=draw`, design: 'DuelResult' },
    ],
  },
  {
    title: 'ฉัน',
    entries: [
      { label: 'โปรไฟล์', to: '/me', design: 'Profile' },
      { label: 'ประวัติการเล่น', to: '/me/runs', design: 'RunHistory' },
      { label: 'ตั้งค่า', to: '/me/settings', design: 'Settings' },
      { label: 'ข้อตกลงการใช้งาน', to: P.legal('terms'), design: 'Legal' },
      { label: 'นโยบายความเป็นส่วนตัว', to: P.legal('privacy'), design: 'Legal' },
    ],
  },
  {
    title: 'หน้าสถานะ / ข้อผิดพลาด',
    entries: [
      { label: 'QR ใช้ไม่ได้', to: '/err/qr', design: 'ErrQR' },
      { label: 'เล่นครบ 3 ครั้งแล้ว', to: '/err/replay', design: 'ErrReplay' },
      { label: 'รอบหมดอายุ', to: '/err/run-expired', design: 'ErrRunExpired' },
      { label: 'ไม่มีอินเทอร์เน็ต', to: '/err/offline', design: 'ErrOffline' },
      { label: 'สถานีปิด', to: '/err/station-closed', design: 'ErrStationClosed' },
      { label: 'เช็กอินหมดเวลา', to: '/err/checkin-expired', design: 'ErrCheckinExpired' },
      { label: 'รหัสกลุ่มใช้ไม่ได้', to: '/join/invalid', design: 'ErrGroupCode' },
      { label: 'ไม่พบหน้า (404)', to: '/404', design: 'ErrNotFound' },
    ],
  },
  {
    title: 'ร้านค้า (พนักงานร้าน)',
    entries: [
      { label: 'เข้าสู่ระบบร้าน', to: '/shop/login', design: 'ShopLogin' },
      { label: 'สแกนส่วนลด', to: '/shop/scan', design: 'ShopScan' },
      { label: 'ยืนยันส่วนลด (บิล)', to: P.shopConfirm('DEMO1500'), design: 'ShopConfirm' },
      { label: 'ยืนยันของรางวัล (เครื่องดื่ม)', to: P.shopConfirm('ITEM1300'), design: 'ShopConfirm' },
      { label: 'QR หมดอายุ', to: P.shopConfirm('EXP1RED0'), design: 'ShopError' },
      { label: 'QR ใช้ไปแล้ว', to: P.shopConfirm('USED0000'), design: 'ShopError' },
      { label: 'ประวัติวันนี้', to: '/shop/history', design: 'ShopHistory' },
    ],
  },
  {
    title: 'หลังบ้าน',
    entries: [
      { label: 'เข้าสู่ระบบพนักงานสวน', to: '/admin/login', design: 'AdminLogin' },
      { label: 'ภาพรวม', to: '/admin', design: 'AdminDashboard' },
      { label: 'การ์ด', to: '/admin/cards', design: 'AdminCards' },
      { label: 'แก้การ์ด', to: P.adminCard(107), design: 'AdminCardEdit' },
      { label: 'สถานี + จุดสำรวจ', to: '/admin/stations', design: 'AdminStations' },
      { label: 'พิมพ์ QR สถานี', to: '/admin/stations/qr-print', design: 'AdminQRPrint' },
      { label: 'ร้านค้า', to: '/admin/shops', design: 'AdminShops' },
      { label: 'การเงิน', to: '/admin/finance', design: 'AdminFinance' },
      { label: 'ตรวจสอบผลเล่น', to: '/admin/review', design: 'AdminReview' },
      { label: 'ตั้งค่าระบบ', to: '/admin/settings', design: 'AdminSettings' },
    ],
  },
];

export const DEMO_ENTRY_COUNT = DEMO_GROUPS.reduce((n, g) => n + g.entries.length, 0);
