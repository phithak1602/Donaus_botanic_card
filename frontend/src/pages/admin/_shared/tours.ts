import type { TourStep } from '@/components/GuideTour';

const ROW = '.admin-main .admin-table tbody tr:first-child';
const HEAD = '.admin-main .admin-table thead';
const FIRST_PANEL = '.admin-main .admin-panel';

const HELP: TourStep = {
  target: 'help',
  title: 'ดูซ้ำได้ทุกเมื่อ',
  body: 'ทุกหน้ามีปุ่มนี้ กดแล้วจะพาดูทีละจุดของหน้านั้น',
};

const THREE_LEVELS: TourStep = {
  selector: HEAD,
  title: 'สามระดับ',
  body: 'แต่ละช่องคือค่าของระดับนั้น ผู้เล่นเลือกระดับก่อนเริ่มรอบ',
};

const LEVEL_START: TourStep = {
  target: 'save',
  title: 'เวลาที่มีผล',
  body: 'แนะนำเที่ยงคืนนี้ คนที่เล่นอยู่จะไม่เจอเกมเปลี่ยนกลางรอบ',
};

const SHOP_CHARTS: TourStep = {
  target: 'charts',
  title: 'กราฟของร้านและรางวัล',
  body: 'ซ้ายคือส่วนลดที่ร้านให้แต่ละวัน ขวาคือของรางวัลที่คนแลกมากที่สุด เลือกช่วงวันที่ได้',
};

export type TourPage =
  | 'main'
  | 'mainPlayers'
  | 'stats'
  | 'statsRank'
  | 'players'
  | 'review'
  | 'reviewNames'
  | 'feedback'
  | 'stations'
  | 'stationEdit'
  | 'stationLevel'
  | 'stationLevelTester'
  | 'stationsGeo'
  | 'cards'
  | 'shops'
  | 'rewards'
  | 'rankPrizes'
  | 'setPoints'
  | 'setLang'
  | 'setDocs'
  | 'setAlerts'
  | 'setHistory';

export const TOURS: Record<TourPage, TourStep[]> = {
  main: [
    {
      target: 'strip',
      title: 'ตัวเลขของวันนี้',
      body: 'ดูได้ทันทีว่าวันนี้มีคนเล่นกี่คน กำลังเล่นอยู่กี่คน และพอใจแค่ไหน',
    },
    {
      target: 'tabs',
      title: 'สลับดูสองเรื่อง',
      body: 'ต้องดูแล คือเรื่องที่รอพนักงาน ส่วนผู้เล่นวันนี้ คือรายชื่อ คะแนน และสถานะ',
    },
    {
      target: 'attention',
      title: 'กดเพื่อไปจัดการ',
      body: 'ปุ่มพาไปหน้าที่แก้เรื่องนั้นได้เลย ทำเสร็จแล้วรายการจะหายไปเอง',
    },
    HELP,
  ],
  mainPlayers: [
    { target: 'tabs', title: 'ผู้เล่นวันนี้', body: 'รายชื่อคนที่เริ่มเล่นวันนี้ คนล่าสุดอยู่บน' },
    { selector: ROW, title: 'กดที่ชื่อ', body: 'เพื่อไปที่ผู้เล่นคนนั้นในหน้าผู้เล่น' },
  ],
  stats: [
    {
      target: 'tabs',
      title: 'สลับดูสองเรื่อง',
      body: 'การเล่น คือจำนวนคนและแต่ละสถานี ส่วนอันดับคะแนน คือใครได้คะแนนสูงสุด',
    },
    {
      target: 'dates',
      title: 'เลือกช่วงวันที่',
      body: 'กดแล้วเลือกช่วงสำเร็จรูป หรือกดวันเริ่มกับวันสุดท้ายบนปฏิทิน',
    },
    {
      target: 'charts',
      title: 'กดดูทีละวันได้',
      body: 'กดวันบนกราฟซ้ายหรือที่แถวดูของวัน ชั่วโมงที่คนเริ่มเล่นและตารางแต่ละสถานีจะเป็นของวันนั้น',
    },
    {
      selector: HEAD,
      title: 'ตารางแต่ละสถานี',
      body: 'อยู่ตอนนี้ คือคนที่อยู่ขณะนี้ ไม่เปลี่ยนตามช่วงวัน ตัวเลขสีแดงคือสถานีที่ควรไปดู',
    },
  ],
  statsRank: [
    {
      target: 'rank-filter',
      title: 'เลือกระดับและฤดูกาล',
      body: 'แต่ละระดับมีอันดับของตัวเอง เลือกฤดูกาลที่ผ่านมา หรือดูรวมทุกฤดูกาลได้',
    },
    {
      selector: HEAD,
      title: 'คนที่ได้คะแนนสูงสุดอยู่บนสุด',
      body: 'หนึ่งคนขึ้นครั้งเดียวด้วยรอบที่ได้คะแนนดีที่สุดของระดับนั้น',
    },
    { selector: ROW, title: 'กดที่ชื่อ', body: 'เพื่อไปที่ผู้เล่นคนนั้นในหน้าผู้เล่น' },
  ],
  players: [
    {
      target: 'tabs',
      title: 'วันนี้หรือทั้งหมด',
      body: 'เล่นวันนี้ คือคนที่เล่นวันนี้ ถ้าหาคนเก่าให้กดทั้งหมด',
    },
    { target: 'search', title: 'ค้นหา', body: 'พิมพ์เบอร์โทรหรือชื่อเล่น' },
    {
      selector: `${ROW} .admin-dots`,
      title: 'จัดการทีละคน',
      body: 'กดจุดสามจุดเพื่อออกรหัสชั่วคราวเมื่อผู้เล่นลืม PIN หรือปรับแต้ม GP',
    },
    {
      selector: `${ROW} .admin-check`,
      title: 'เลือกหลายคน',
      body: 'ติ๊กหน้าชื่อ แล้วปุ่มลบผู้เล่นจะขึ้นเหนือตาราง',
    },
  ],
  review: [
    { target: 'tabs', title: 'เรื่องที่รอตรวจ', body: 'ตัวเลขข้างหัวข้อคือจำนวนที่ยังไม่ได้ตรวจ' },
    {
      selector: ROW,
      title: 'ทำไมคะแนนถูกพัก',
      body: 'ระบบพักให้เองเมื่อเล่นจบเร็วหรือนานผิดปกติ แตะจอเร็วเกินคน หรือได้คะแนนเกินที่เกมให้ได้',
    },
    {
      selector: `${ROW} td:last-child`,
      title: 'ตัดสิน',
      body: 'ยืนยันคะแนนเมื่อเล่นจริง ตัดคะแนนเมื่อไม่ใช่การเล่นจริง',
    },
  ],
  reviewNames: [
    { selector: ROW, title: 'ชื่อที่ถูกรายงาน', body: 'ชื่อนี้ซ่อนจากอันดับอยู่ระหว่างรอตรวจ' },
    {
      selector: `${ROW} td:last-child`,
      title: 'ตัดสิน',
      body: 'ชื่อนี้ใช้ได้ จะกลับไปขึ้นอันดับ ถ้าเปลี่ยนเป็นชื่อสุ่ม ผู้เล่นจะได้รับแจ้งในเกม',
    },
  ],
  feedback: [
    { target: 'dates', title: 'เลือกช่วงวันที่', body: 'คะแนนรวมและความเห็นเปลี่ยนตามช่วงที่เลือก' },
    {
      target: 'stars',
      title: 'เลือกดูตามดาว',
      body: 'กดจำนวนดาวเพื่อดูเฉพาะความเห็นนั้น หรือเรียงจากดาวน้อยก่อนเพื่ออ่านเรื่องที่ควรแก้',
    },
  ],
  stations: [
    { selector: ROW, title: 'สถานีที่มีปัญหาอยู่บนสุด', body: 'ตัวหนังสือสีแดงบอกว่าเกิดอะไรขึ้น' },
    {
      selector: `${ROW} [role="switch"]`,
      title: 'ใช้เกมสำรอง',
      body: 'เปิดสวิตช์เมื่อกล้องมีปัญหา ผู้เล่นจะได้เกมที่ไม่ใช้กล้องแทน',
    },
    {
      selector: `${ROW} .adm-btn-soft`,
      title: 'แก้รายละเอียดเกม',
      body: 'แก้ชื่อเกม วิธีเล่น คำอธิบาย และความยาก พร้อมดูตัวอย่าง',
    },
    { target: 'qr-signs', title: 'ป้าย QR', body: 'พิมพ์ป้ายใหม่เมื่อป้ายเสียหาย' },
  ],
  stationEdit: [
    {
      target: 'edit-language',
      title: 'แก้ทีละภาษา',
      body: 'ข้อความแยกสามภาษา ภาพกับมาสคอตใช้ร่วมกัน',
    },
    { target: 'edit-image', title: 'เปลี่ยนภาพ', body: 'กดภาพเพื่อเลือกภาพอื่นหรืออัปโหลดภาพใหม่' },
    {
      target: 'preview',
      title: 'ดูตัวอย่าง',
      body: 'หน้าจอด้านล่างเปลี่ยนตามที่พิมพ์ทันที สลับดูได้สองหน้า',
    },
    { target: 'save', title: 'เผยแพร่เมื่อพร้อม', body: 'ผู้เล่นยังไม่เห็นการแก้จนกว่าจะกดเผยแพร่' },
  ],
  stationLevel: [
    THREE_LEVELS,
    { target: 'score-levels', title: 'เกณฑ์คะแนน', body: 'คะแนนขั้นต่ำที่ต้องได้ในแต่ละขั้น' },
    LEVEL_START,
  ],
  stationLevelTester: [
    THREE_LEVELS,
    {
      target: 'score-levels',
      title: 'เกณฑ์คะแนน',
      body: 'กดช่องตัวเลขเพื่อแก้คะแนนขั้นต่ำของแต่ละขั้น',
    },
    LEVEL_START,
  ],
  stationsGeo: [
    {
      selector: ROW,
      title: 'จุดที่ยังไม่มีพิกัดอยู่บนสุด',
      body: 'วางพิกัดจาก Google Maps ได้ทั้งบรรทัด แล้วกดบันทึกพิกัดเหนือตาราง',
    },
  ],
  cards: [
    {
      selector: '.admin-main .admin-table tbody tr:nth-child(2)',
      title: 'เลือกการ์ด',
      body: 'กดชื่อพืช ฟอร์มแก้การ์ดจะเปลี่ยนตาม',
    },
    {
      target: 'save-card',
      title: 'บันทึกการ์ด',
      body: 'กรอกไม่ครบก็บันทึกไว้ทำต่อได้ กรอกครบแล้วสถานะจะเปลี่ยนเป็นข้อมูลครบเอง',
    },
    {
      target: 'publish-season',
      title: 'เผยแพร่ฤดูกาล',
      body: 'กดได้เมื่อข้อมูลครบทุกใบ ผู้เล่นจะได้การ์ดชุดนี้หลังเผยแพร่',
    },
  ],
  shops: [
    SHOP_CHARTS,
    {
      selector: `${ROW} [role="switch"]`,
      title: 'พักร้านชั่วคราว',
      body: 'ปิดแล้วผู้เล่นจะไม่เห็นร้านนี้ และร้านสแกน QR ไม่ได้จนกว่าจะเปิดอีกครั้ง',
    },
    {
      selector: `${ROW} .admin-dots`,
      title: 'ปุ่มจัดการ',
      body: 'กดจุดสามจุดเพื่อแก้ข้อมูลร้าน หรือเพิ่มพนักงานที่สแกน QR ให้ร้าน',
    },
  ],
  rewards: [
    SHOP_CHARTS,
    {
      selector: `${ROW} [role="switch"]`,
      title: 'เปิดหรือปิดของรางวัล',
      body: 'ปิดแล้วผู้เล่นจะแลกไม่ได้ทันที',
    },
    {
      selector: `${ROW} .admin-dots`,
      title: 'ปุ่มจัดการ',
      body: 'กดจุดสามจุดเพื่อแก้ชื่อ แต้ม จำนวน รูปหรือไฟล์ หรือลบของรางวัล',
    },
  ],
  rankPrizes: [{ selector: ROW, title: 'รางวัลของแต่ละอันดับ', body: 'ใช้กับทุกระดับ ง่าย กลาง ยาก ระดับละหนึ่งคน' }],
  setPoints: [
    {
      selector: '.admin-main .admin-table',
      title: 'ผู้เล่นได้ GP จากอะไร',
      body: 'คลิกตัวเลขเพื่อแก้ แต้มที่ผู้เล่นได้ไปแล้วไม่เปลี่ยน',
    },
    { target: 'publish', title: 'เผยแพร่', body: 'แก้เสร็จแล้วกดที่นี่ มีผลทันที' },
  ],
  setLang: [
    { target: 'tabs', title: 'ค่าแยกตามเรื่อง', body: 'กดหัวข้อเพื่อไปยังค่าที่ต้องการ' },
    {
      selector: FIRST_PANEL,
      title: 'ภาษาที่ผู้เล่นเลือกได้',
      body: 'ติ๊กภาษาที่เปิดใช้ และเลือกภาษาที่แสดงแทนเมื่อยังไม่มีคำแปล',
    },
  ],
  setDocs: [
    {
      selector: FIRST_PANEL,
      title: 'เอกสารและใบเสร็จ',
      body: 'เลือกเอกสารและภาษาก่อนแก้ข้อความ ข้อมูลใบเสร็จอยู่ด้านล่าง',
    },
  ],
  setAlerts: [
    {
      selector: FIRST_PANEL,
      title: 'เตือนเมื่อไร',
      body: 'ตั้งจำนวนคนที่นับว่าแน่น และความถี่ที่นับว่ากล้องมีปัญหา',
    },
  ],
  setHistory: [
    {
      selector: FIRST_PANEL,
      title: 'ประวัติการแก้',
      body: 'ดูว่าใครแก้ค่าอะไร เมื่อไร จากค่าเดิมเป็นค่าใหม่',
    },
  ],
};
