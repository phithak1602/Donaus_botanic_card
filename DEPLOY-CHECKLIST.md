# DEPLOY-CHECKLIST · Botanic Card Quest

รายการตรวจก่อนและหลังขึ้น server ใช้คู่กับ `handoff/docs/13-deploy.md` (ขั้นตอนละเอียดอยู่ที่นั่น) ไฟล์นี้เพิ่มเฉพาะสิ่งที่เกิดขึ้นระหว่างพัฒนา และสิ่งที่ต้องตัดสินใจก่อนเปิดใช้จริง

ติ๊ก `[x]` เมื่อทำแล้ว · ⚠ = ต้องได้คำตอบจากเจ้าของโปรเจกต์ก่อน (รายละเอียดใน `DECISIONS.md`)

---

## 1. บนเครื่อง dev ก่อน build

- [ ] `npm ci` ที่ราก
- [ ] `npm run typecheck` ไม่มี error
- [ ] `npm test` ผ่านทั้งหมด (shared + server + web) · server test ใช้ฐาน `botanic_card_quest_test` (สร้างจาก `database/schema.sql` + `seed.sql`)
- [ ] `npm run e2e` (Game Lab 19 เกม × 3 ระดับ) และ `npm run e2e:flows` (เส้นทางผู้เล่น รอบเต็ม 10 สถานี ร้านค้า ดวล) ผ่าน
- [ ] `npm run build` → ได้ `frontend/dist/` และ `backend/dist/server.js` (+ `.map`)
- [ ] ตรวจว่า `frontend/dist/config.js` ไม่มี URL ของเครื่อง dev (ค่าเริ่ม = ใช้โดเมนเดียวกับหน้าเว็บ)

## 2. เตรียม server ครั้งแรก

- [ ] Node.js LTS 20 ขึ้นไป · `npm i -g pm2` · MySQL 8.0.16+ · Nginx หรือ Apache · **HTTPS** (กล้อง ไจโร และ PWA ใช้ไม่ได้ถ้าไม่มี)
- [ ] ตั้ง web server จากไฟล์ใน `deploy/` (`nginx-site.conf` หรือ `apache-htaccess`): เสิร์ฟ dist · `/api` และ `/socket.io` (WebSocket) ไป Node · `/uploads` ไป `UPLOAD_DIR` · path อื่นกลับ `index.html`
  - ภาพแชร์การ์ด/รอบ อยู่ที่ `/api/share/...` จึงผ่าน `/api` อยู่แล้ว ไม่ต้องตั้งเพิ่ม
- [ ] ฐานข้อมูล + ผู้ใช้ของแอป `bcq_app` สิทธิ์แค่ SELECT/INSERT/UPDATE/DELETE (ตาม 13 ข้อ C2) · การรัน migration ใช้ผู้ใช้ที่มีสิทธิ์ ALTER/CREATE (เช่น root) แยกต่างหาก
  - migration 003 และ 007 สร้างและลบ stored procedure ชั่วคราว ต้องมีสิทธิ์ CREATE ROUTINE/ALTER ROUTINE ตอนรัน
- [ ] โฟลเดอร์ `/var/www/botanic-card-quest/backend/`, `/var/www/botanic-card-quest/frontend/`, `/var/botanic-card-quest/uploads/` (เจ้าของ = ผู้ใช้ที่รัน pm2 เขียนได้)
- [ ] `.env` สร้างบน server จาก `backend/.env.example` **ห้ามอัปจากเครื่อง dev**
  - [ ] `JWT_SECRET` สุ่มใหม่ยาว ≥ 48 byte
  - [ ] `PUBLIC_BASE_URL`, `CORS_ORIGINS` = โดเมนจริง (https) · `COOKIE_SECURE=true` · `TRUST_PROXY=1`
  - [ ] `PAYMENT_PROVIDER` เป็นผู้ให้บริการจริง **ไม่ใช่ mock** ก่อนปิดเล่นฟรี (mock ถือว่าจ่ายเงินแล้วโดยไม่มีเงินเข้า)
  - [ ] `UPLOAD_DIR` อยู่นอกโฟลเดอร์ dist
  - [ ] `PRIVATE_DIR` (ไฟล์วอลเปเปอร์ที่ผู้เล่นแลก) อยู่นอก `UPLOAD_DIR` และนอกโฟลเดอร์ที่ web server เสิร์ฟ ผู้ใช้ที่รัน pm2 เขียนได้ ถ้าไม่ตั้งค่าจะใช้ `backend/private-files/`
  - [ ] `ADMIN_ALLOWED_IPS` ถ้าต้องการจำกัดเครื่องที่เข้าหลังบ้าน
- [ ] **sharp (ย่อภาพ/ภาพแชร์)**: เป็นไลบรารี native จึงไม่อยู่ใน bundle ใน `/var/www/botanic-card-quest/backend/` รัน `npm i sharp@0.35.6 --omit=dev` ครั้งเดียว (ข้อยกเว้นของ "ไม่ต้อง npm install บน server" ใน 13)
  - ถ้าไม่ติดตั้ง: แอปยังทำงาน แต่ภาพแชร์ตอบ 503 และภาพที่พนักงานอัปโหลดจะไม่ถูกย่อ/แปลงเป็น WebP
- [ ] ฟอนต์ไทยและจีนบน Linux สำหรับภาพแชร์ (ภาพแชร์วาดตัวอักษรด้วยฟอนต์ของเครื่องผ่าน fontconfig): ติดตั้ง Prompt ถ้ามี ไม่งั้น Noto Sans Thai + Noto Sans CJK เช่น `apt install fonts-noto-core fonts-noto-cjk` แล้ว `fc-cache -f`

## 3. ฐานข้อมูล

### ครั้งแรก (ยังไม่มีผู้เล่นจริง)
- [ ] บน XAMPP รัน `database/reset-test-data.sql` (ลบผู้เล่น/การเล่น/แต้ม/บัญชีทดสอบ เก็บเนื้อหาเกม สุ่ม `qr_secret` ใหม่)
- [ ] Export จาก phpMyAdmin ตาม 13 ข้อ C3 แล้ว import บน server
- [ ] ตรวจ `SELECT version FROM schema_version` บน server มีครบทุกเวอร์ชันของ `database/migrations/` (ดูหัวข้อถัดไป)

### อัปเดตเมื่อเปิดใช้แล้ว
- [ ] **ห้าม import ไฟล์ .sql ทั้งก้อนทับ** (ข้อมูลผู้เล่นหาย)
- [ ] สำรองฐานข้อมูลก่อนทุกครั้ง (`mysqldump --single-transaction --routines ...`)
- [ ] รัน migration ที่ยังไม่เคยรัน **ก่อน** อัป API ใหม่:
  ```bash
  tools/apply-migrations.sh botanic_card_quest -u root -p
  ```
  สคริปต์ดูจากตาราง `schema_version` ว่าไฟล์ไหนรันแล้ว แล้วรันที่เหลือตามลำดับเลข (ทุกไฟล์รันซ้ำได้ปลอดภัย)
- [ ] **รุ่นแจกต้นไม้ (migration 025, `tree_days`, `tree_exchange`)**
  - ก่อน deploy รัน `SELECT @@log_bin, @@binlog_format;` บนฐานข้อมูลจริง ถ้า `log_bin` เป็น 1 ค่า format ต้องเป็น ROW หรือ MIXED ห้าม STATEMENT เพราะการยืนยันต้นไม้ใช้ transaction แบบ READ COMMITTED
  - migration 025 ต้องรันผ่าน pipeline เท่านั้น (`tools/apply-migrations.sh` หรือขั้น deploy อัตโนมัติ) ห้าม import ไฟล์ด้วยมือ
  - หลัง deploy tester ตั้งวันเริ่มแจก `tree_exchange.start_date` (ค่านี้ tester ตั้งได้คนเดียว หน้าตั้งค่ายังไม่มีช่องนี้ ตั้งผ่าน `PUT /api/admin/settings` ด้วยบัญชี tester)
  - เจ้าหน้าที่สวนตั้งจุดรับต้นไม้เป็น "ซุ้มกิจกรรมของสำนักจัดการสวนพฤกษศาสตร์" (เจ้าของงานระบุเมื่อ 2026-12-23) ที่หลังบ้าน แท็บของรางวัล "แก้จุดรับต้นไม้" แล้วจึงเปิดสวิตช์ เปิดให้แลก ต้นไม้ (เปิดโดยไม่มีจุดรับภาษาไทย ระบบไม่ยอมบันทึกและขึ้นว่า "ใส่จุดรับต้นไม้ภาษาไทยก่อนเปิดให้แลก")
- [ ] **migration 016 (`phone_pins`, เข้าระบบด้วย PIN 2026-12-16)** เป็น `CREATE TABLE` ถ้าผู้ใช้ฐานข้อมูลใน `backend/.env` ไม่มีสิทธิ์ CREATE ให้รัน 016 ด้วย root ก่อน merge เวอร์ชันนี้ ไม่อย่างนั้นขั้น deploy อัตโนมัติจะล้มก่อน reload API (API เดิมยังทำงานต่อ)
  - หลัง deploy หน้าเว็บที่ยังเปิดค้างจากรุ่นเก่าเรียก `/auth/otp` จะได้ 410 `APP_UPDATED` ผู้เล่นรีเฟรชหน้าเดียวก็ได้รุ่นใหม่ (`index.html` ตั้ง no-cache)
  - ผู้เล่นเก่าที่ยังเข้าระบบอยู่จะถูกพาไปตั้ง PIN ที่หน้าแผนที่ ผู้เล่นเก่าที่ไม่ได้เข้าระบบอยู่ต้องให้เจ้าหน้าที่ออกรหัสชั่วคราวที่หน้า admin "PIN ผู้เล่น"

| ไฟล์ | schema_version | เนื้อหา |
|---|---|---|
| 002_name_reports_groups.sql | 1.0.1 | รายงานชื่อทีม/โรงเรียน |
| 003_shops_admin.sql | 1.0.2 | รหัสร้าน ที่ตั้งร้าน ภาพ/ชนิดของรางวัล |
| 004_legal_receipt_settings.sql | 1.0.3 | ค่าตั้ง legal_docs, receipt |
| 005_duel_live_settings.sql | 1.0.4 | ค่าตั้งดวลสด duel_live |
| 006_finance_admin.sql | 1.0.5 | ตาราง order_refunds, ค่าตั้ง admin, payment |
| 007_card_review.sql | 1.0.6 | สถานะตรวจ/อนุมัติการ์ด |
| 008_park_always_open.sql | 1.0.7 | เปิดสวน 24 ชม. (park_hours.always_open = true) แก้ข้อมูลอย่างเดียว · ปิดได้ในหลังบ้าน |
| 009_no_middle_dot.sql | 1.0.8 | ตัดเครื่องหมาย "·" ในข้อความที่ผู้เล่นเห็น (ข้อมูลอย่างเดียว) |
| 010_card_art_samples.sql | 1.0.9 | ภาพการ์ดตัวอย่าง 5 ใบ (เฉพาะการ์ดที่ยังไม่มีภาพ) |
| 011_card_art_stations_1_6.sql | 1.0.10 | ภาพการ์ด สถานี 1–6 (เฉพาะการ์ดที่ยังไม่มีภาพ) |
| 012_random_match_any_atk.sql | 1.0.11 | ดวลสุ่มคู่จับกับใครก็ได้ (duel.match_atk_band_pct = 100) |
| 013_greenhouse_map_positions.sql | 1.0.12 | พิกัดและชื่อโรงเรือน 10 สถานีตามเอกสารสรุปโรงเรือน (แผนที่จริง) แก้ข้อมูลอย่างเดียว |
| 014_cotton_catch.sql | 1.0.13 | สถานี 3 เปลี่ยนเป็นเกมเก็บปุยฝ้าย (stations.game_type และค่า difficulty/step_rules) แก้ข้อมูลอย่างเดียว |

## 4. ขึ้น API และเว็บ

- [ ] อัป `backend/dist/server.js`, `server.js.map`, `backend/ecosystem.config.cjs` ไป `/var/www/botanic-card-quest/backend/`
- [ ] ครั้งแรก: `node dist/server.js --create-admin` สร้างแอดมินจริง (ใช้รหัสผ่านยาว)
- [ ] `pm2 start ecosystem.config.cjs` (ครั้งแรก) หรือ `pm2 reload bcq-api` (อัปเดต) · `pm2 save && pm2 startup`
- [ ] **process เดียวเท่านั้น** (ห้องดวล คิวจับคู่ และงานตามเวลาอยู่ในหน่วยความจำ) ห้ามเปลี่ยนเป็น cluster
- [ ] `curl -s http://127.0.0.1:4000/api/health` ได้ `{"ok":true,"db":true,...}`
- [ ] `pm2 install pm2-logrotate`
- [ ] อัปทุกไฟล์ใน `frontend/dist/` ไป `/var/www/botanic-card-quest/frontend/` · ไม่ต้องลบโฟลเดอร์ uploads
- [ ] `sw.js`, `config.js`, `index.html`, `/locales/` ส่ง `Cache-Control: no-cache` (มีในไฟล์ตั้งค่าตัวอย่างแล้ว)

## 4.2 nginx: บีบอัดไฟล์และ cache (คนที่มี SSH เข้า server ทำครั้งเดียว)

ตรวจเว็บจริงเมื่อ 14 ธ.ค. 2569 พบว่า nginx บีบอัดแค่ HTML ส่วน JS 465 KB, CSS, `locales/*.json` และ `sw.js` ส่งแบบไม่บีบอัด ผู้เล่นเปิดครั้งแรกโหลดราว 956 KB แทนที่จะเป็นราว 330 KB และ `manifest.webmanifest` ส่งเป็น `application/octet-stream` ไฟล์ `deploy/nginx-site.conf` มีค่าที่ถูกแล้ว ให้คัดลอกเฉพาะส่วนต่อไปนี้ไปใส่ใน server block ของ `botanic.donaus-dev.net` บน server

- [ ] สำรองไฟล์เดิมก่อน: `sudo cp /etc/nginx/sites-available/<ไฟล์ของเว็บนี้> ~/nginx-botanic.bak`
- [ ] ใส่บล็อก `gzip ...` ทั้ง 6 บรรทัด
- [ ] ใส่ `location = /manifest.webmanifest { ... }`
- [ ] `/assets/` ใช้ `public, max-age=31536000, immutable` (ตอนนี้บน server เป็นค่านี้อยู่แล้ว ไม่ต้องแก้ถ้าตรง)
- [ ] `/assets/images/` ใช้ `public, max-age=3600, must-revalidate` แทน 7 วันที่ server ใช้อยู่ ภาพในโฟลเดอร์นี้ชื่อไม่เปลี่ยนเมื่อแทนที่ (เช่นแผนที่ใหม่) ถ้า cache 7 วัน ผู้เล่นที่ไม่ได้ติดตั้งแอปจะเห็นภาพเก่าไปอีกหนึ่งสัปดาห์
- [ ] `sudo nginx -t` ต้องขึ้น `syntax is ok` และ `test is successful` ถ้าไม่ผ่าน อย่า reload ให้คืนไฟล์จาก `~/nginx-botanic.bak`
- [ ] `sudo systemctl reload nginx` (reload ไม่ตัดผู้เล่นที่เชื่อมต่ออยู่)
- [ ] ตรวจจากเครื่องไหนก็ได้ (เปลี่ยนชื่อไฟล์ JS ตามที่ `index.html` อ้าง):
  ```bash
  curl -sI -H 'Accept-Encoding: gzip' https://botanic.donaus-dev.net/assets/index-<hash>.js | grep -iE 'content-encoding|cache-control'
  # ต้องได้ Content-Encoding: gzip และ Cache-Control: public, max-age=31536000, immutable
  curl -sI -H 'Accept-Encoding: gzip' https://botanic.donaus-dev.net/locales/th.json | grep -iE 'content-encoding|cache-control'
  # ต้องได้ Content-Encoding: gzip และ Cache-Control: no-cache
  curl -sI https://botanic.donaus-dev.net/manifest.webmanifest | grep -i content-type
  # ต้องได้ application/manifest+json
  curl -sI https://botanic.donaus-dev.net/assets/images/map_greenhouse.webp | grep -i cache-control
  # ต้องได้ public, max-age=3600, must-revalidate
  ```
- [ ] ย้อนกลับ: `sudo cp ~/nginx-botanic.bak /etc/nginx/sites-available/<ไฟล์ของเว็บนี้> && sudo nginx -t && sudo systemctl reload nginx`

## 4.3 โดเมนพนักงาน: หลังบ้านและร้านค้า (คนที่มี SSH เข้า server ทำครั้งเดียว)

หลังบ้าน (`/admin`) กับแอปร้านค้า (`/shop`) ย้ายไปอยู่ที่ `https://staff-botanic.donaus-dev.net` ใช้ไฟล์เว็บชุดเดียวกันและ API ตัวเดียวกับเกม ไม่ต้อง build เพิ่ม ไม่ต้องแก้ `.env` ไม่ต้องพิมพ์ป้าย QR ใหม่ (QR สถานีเป็นข้อความ `BCQ:S:...` ไม่ผูกกับโดเมน) ถ้าจะใช้ชื่ออื่น ให้เปลี่ยนชื่อใน `deploy/nginx-staff.conf` และบรรทัด redirect ใน `deploy/nginx-site.conf` ให้ตรงกัน

- [ ] DNS: A record `staff-botanic` และ `www.staff-botanic` ชี้ไป `163.44.196.172` (IP เดียวกับ `botanic`) ตรวจด้วย `dig +short staff-botanic.donaus-dev.net` ต้องได้ IP ของ server
- [ ] ใบรับรอง HTTPS: `sudo certbot certonly --nginx -d staff-botanic.donaus-dev.net -d www.staff-botanic.donaus-dev.net` ไฟล์จะอยู่ที่ `/etc/letsencrypt/live/staff-botanic.donaus-dev.net/` ตามที่ config อ้าง
- [ ] port ของ API และที่เก็บไฟล์อัปโหลดใน `deploy/nginx-staff.conf` ต้องตรงกับ server (ตอนตั้งครั้งแรก 15 ธ.ค. 2569: `PORT=9132` ใน `backend/.env` และ `/var/www/botanic-card-quest/uploads/`) ตรวจด้วย `grep -E '^(PORT|HOST)=' /var/www/botanic-card-quest/backend/.env`
- [ ] คัดลอก `deploy/nginx-staff.conf` ไปที่ `/etc/nginx/sites-available/botanic-staff` แล้ว `sudo ln -s /etc/nginx/sites-available/botanic-staff /etc/nginx/sites-enabled/` ถ้า nginx เป็นรุ่น 1.25.1 ขึ้นไป ให้แก้บรรทัด `listen` ตามหมายเหตุในไฟล์
- [ ] `sudo nginx -t` ผ่านแล้วจึง `sudo systemctl reload nginx`
- [ ] ตรวจโดเมนใหม่:
  ```bash
  curl -sI https://staff-botanic.donaus-dev.net/ | grep -i location          # ต้องได้ /admin/login
  curl -s -o /dev/null -w '%{http_code}\n' https://staff-botanic.donaus-dev.net/admin/login   # 200
  curl -s -o /dev/null -w '%{http_code}\n' https://staff-botanic.donaus-dev.net/shop/login    # 200
  curl -s -o /dev/null -w '%{http_code}\n' https://staff-botanic.donaus-dev.net/api/me        # 401
  curl -sI https://staff-botanic.donaus-dev.net/map | grep -i location       # ต้องได้ https://botanic.donaus-dev.net/map
  ```
  แล้วเข้าสู่ระบบหลังบ้านด้วยเบราว์เซอร์จริงหนึ่งครั้ง และลองสแกนส่วนลดด้วยบัญชีร้านค้าหนึ่งครั้ง (แอปร้านค้าใช้กล้อง ต้องเป็น HTTPS)
- [ ] เมื่อโดเมนใหม่ใช้ได้แล้ว จึงเพิ่มบรรทัด `location ~ ^/(admin|shop)(/|$) { return 302 ...; }` จาก `deploy/nginx-site.conf` ลงใน server block ของ `botanic.donaus-dev.net` (สำรองไฟล์ก่อนเหมือนข้อ 4.2) แล้ว `nginx -t` และ reload ลิงก์หรือ bookmark เก่าจะพาไปโดเมนใหม่เอง ตรวจ: `curl -sI https://botanic.donaus-dev.net/admin/login | grep -i location` ต้องได้ `https://staff-botanic.donaus-dev.net/admin/login`
- [ ] แจ้งพนักงานหลังบ้านและพนักงานร้านว่าต้องเข้าสู่ระบบใหม่หนึ่งครั้ง (cookie แยกตามโดเมน) ผู้เล่นไม่ต้องทำอะไร
- [ ] ย้อนกลับ: ลบบรรทัด redirect ออกจาก server block ของเกม แล้ว `sudo rm /etc/nginx/sites-enabled/botanic-staff && sudo nginx -t && sudo systemctl reload nginx` หลังบ้านกลับไปใช้ที่ `botanic.donaus-dev.net/admin` ได้ทันที

## 4.1 Deploy อัตโนมัติ (GitHub Actions)

ไฟล์ `.github/workflows/deploy.yml` ทำข้อ 3 (อัปเดต) และข้อ 4 ให้เองทุกครั้งที่ push เข้า `main` (ยกเว้นแก้แค่ไฟล์ `.md`) หรือกด Run workflow ในแท็บ Actions

ลำดับ:
1. **test:** `npm ci` → โหลด schema + seed ลง MySQL 8 ชั่วคราว → ลองรัน migration ล่าสุด → typecheck → lint → test ทั้ง shared, server, web → build → ตรวจว่าไม่มีไฟล์ `.map` ในเว็บ
2. **deploy** (ทำเมื่อ test ผ่านเท่านั้น): สำรองฐานข้อมูลไว้ที่ `/var/www/botanic-card-quest/backend/backups/` (เก็บ 14 ไฟล์ล่าสุด) → รัน `tools/apply-migrations.sh` → อัป `server.js` (+ `.map`) ไปไว้ที่ `backend/` โดยตรง → `pm2 reload bcq-api` → รอ `/api/health` ตอบ `"db":true` ภายใน 30 วินาที ไม่ผ่านถือว่า deploy ล้มเหลว → อัปเนื้อหาใน `web/dist/` ไป `/var/www/botanic-card-quest/frontend/` (ไม่มีโฟลเดอร์ dist ซ้อน) → ตรวจว่าเว็บจริงเสิร์ฟ build ใหม่แล้ว
- ไม่ส่ง `.env` และไม่ทับ `config.js` บน server (แก้ที่ server ได้ตามเดิม)
- rsync ไม่ใช้ `--delete`: ไฟล์ assets เก่ายังอยู่ ผู้เล่นที่เปิดแอปเวอร์ชันเก่าค้างไว้จึงไม่เจอไฟล์หาย

**ตั้งค่าครั้งแรก**
- [ ] GitHub → Settings → Secrets and variables → Actions → Secrets: `SERVER_HOST`, `SERVER_USER`, `SERVER_SSH_KEY` (private key ทั้งไฟล์) · ต้องเป็นคนที่มีสิทธิ์ admin ของ repo ตั้ง
- [ ] Variables (ไม่บังคับ): `SSH_PORT` (ค่าเริ่ม 222), `SITE_URL` (ค่าเริ่ม `https://botanic.donaus-dev.net`)
- [ ] ผู้ใช้ `SERVER_USER` บน server เขียน `/var/www/botanic-card-quest/backend/` และ `/var/www/botanic-card-quest/frontend/` ได้ เป็นผู้ใช้เดียวกับที่รัน pm2 · สำรองและ migration ใช้ผู้ใช้ฐานข้อมูลจาก `backend/.env` (DB_USER/DB_PASSWORD เขียนลงไฟล์ชั่วคราวสิทธิ์ 600 แล้วลบทิ้ง) ผู้ใช้นี้ต้องมีสิทธิ์ SELECT/UPDATE/INSERT และ LOCK TABLES พอสำหรับ mysqldump · migration ที่เปลี่ยนโครงสร้างตาราง (ALTER/CREATE) ยังต้องรันเองด้วยผู้ใช้ root
- [ ] โครงบน server แบนแล้ว (11 ธ.ค. 2569): `backend/server.js` + `backend/.env` + `backend/ecosystem.config.cjs` (script `./server.js`, interpreter `/opt/node24/bin/node`) และหน้าเว็บอยู่ที่ `frontend/` ตรง ๆ ซึ่งเป็น `root` ของ nginx · `ecosystem.config.cjs` บน server เป็นของ server เอง workflow ไม่อัปทับ

**ย้อนกลับ (rollback)**
- โค้ด: GitHub → Actions → Test and deploy → เลือก run ที่ผ่านก่อนหน้า → Re-run jobs (ใช้ build เดิมของ run นั้น เก็บไว้ 7 วัน) หรือ revert commit แล้ว push
- ฐานข้อมูล (เมื่อ migration ทำข้อมูลเสีย): `gunzip -c /var/www/botanic-card-quest/backend/backups/<ไฟล์>.sql.gz | mysql <DB_NAME>` ข้อมูลที่เกิดหลังเวลาสำรองจะหาย

## 5. ตรวจหลังขึ้น (smoke test บนมือถือจริง ผ่าน HTTPS)

- [ ] หน้าแรก 3 ภาษา · สลับภาษาได้ · ติดตั้ง PWA ได้
- [ ] สมัคร + OTP จริง · ซื้อรอบด้วยการจ่ายเงินจริง (ยอดน้อย) · คืนเงินรายการนั้นจากหลังบ้าน
- [ ] สแกน QR สถานีที่พิมพ์ติดไว้ → เล่น → ได้การ์ด + GP · เปิดหน้า GP history ยอดตรง
- [ ] ปฏิเสธกล้อง → สลับเกมสำรองเอง (สถานี 2, 8, 10)
- [ ] ปิดเน็ตระหว่างเล่น → เล่นจบ → เปิดเน็ต → ผลถูกส่ง (คิวออฟไลน์)
- [ ] แลกส่วนลด → ร้านสแกน QR ยืนยัน · QR ใช้ซ้ำไม่ได้ · หมดอายุใน 5 นาที
- [ ] ดวลกับบอท และดวลกับเพื่อนสองเครื่อง (WebSocket ผ่าน proxy)
- [ ] เปิดลิงก์แชร์การ์ดในแอปแชท เห็นภาพตัวอย่าง (ถ้าไม่เห็น ตรวจ sharp + ฟอนต์)
- [ ] หลังบ้าน: เข้าสู่ระบบ · ใส่พิกัดสถานี/จุดนักสำรวจจริง · พิมพ์ QR สถานี (ถาวร) ไปติดที่โรงเรือน · ดูแดชบอร์ด
- [ ] หลังบ้าน → การ์ดและฤดูกาล: อนุมัติการ์ด แล้ว **เผยแพร่ฤดูกาล** ก่อนเปิดขาย (ข้อมูลตั้งต้นเป็น draft · หลังมีฤดูกาลที่เคยเผยแพร่แล้ว ระบบจะไม่ขายรอบในฤดูกาล draft และรายการฤดูกาลในหน้าสะสมการ์ดไม่แสดง draft)

## 6. ระยะ 7 ที่ต้องทำบนอุปกรณ์/สถานที่จริง (ทำในเครื่อง dev ไม่ได้)

- [ ] ทดสอบบนมือถือรุ่นกลาง–ล่าง ทั้ง iOS Safari และ Android Chrome (ทุกเกม 3 ระดับ)
- [ ] ทดสอบเกม AR (สถานี 2, 8, 10 และแว่นขยายนักสำรวจ) ในโรงเรือนจริง แสง/ความชื้นจริง
- [ ] ปรับเกณฑ์ตัวเดิน (walk detector) จากการเดินจริง ⚠
- [ ] load test ตามจำนวนผู้เข้างานช่วงพีค (เป้า: API + Socket.IO process เดียว) ถ้าไม่พอ แยก duel เป็น process ของตัวเองก่อน
- [ ] ปรับเกณฑ์ขั้นของแต่ละเกมจากผลเล่นจริง (เป้า 5–10% ได้ขั้น 10) แก้ได้ที่หลังบ้าน → ตั้งค่าเกม → ความยาก ไม่ต้อง deploy

## 7. ความปลอดภัย / PDPA / ดูแลระบบ

- [ ] สำรองฐานข้อมูลทุกคืน (เก็บ ≥ 30 วัน) + สำรอง `UPLOAD_DIR` และ `PRIVATE_DIR` · ทดลองกู้คืนอย่างน้อย 1 ครั้ง
- [ ] ตรวจว่า rate limit ทำงานหลัง proxy (ต้องมี `TRUST_PROXY=1` ไม่งั้นทุกคนจะใช้ IP เดียวกัน)
- [ ] audit log: การแก้ค่าตั้ง คืนเงิน ปรับ GP ตรวจผลเล่น อนุมัติการ์ด พิมพ์ QR มีแถวใน `audit_log`
- [ ] เด็กต่ำกว่า 15 ปีต้องมีความยินยอมผู้ปกครอง · กระดานอันดับแสดงแค่ชื่อเล่น
- [ ] บัญชีพนักงานทดสอบถูกลบ (reset-test-data.sql) และสร้างบัญชีจริงใหม่บน server

## 8. ต้องได้คำตอบ/เนื้อหาจากเจ้าของก่อนเปิดใช้จริง ⚠

ค่าที่ระบบทำเป็นค่าตั้งไว้แล้ว เปลี่ยนในหลังบ้านได้โดยไม่ต้อง deploy แต่ต้องมีค่าจริง:

- [ ] ข้อความกฎหมายเต็ม 3 ภาษา (ข้อตกลง / นโยบายความเป็นส่วนตัว / ผู้ปกครอง) + เวอร์ชัน + วันที่มีผล → หลังบ้าน → ตั้งค่าเกม (`legal_docs`) ตอนนี้เป็นข้อความ placeholder
- [ ] ข้อมูลผู้ออกใบเสร็จ (ชื่อ ที่อยู่ เลขผู้เสียภาษี) และสถานะ VAT (`receipt`) ตอนนี้พิมพ์บรรทัดแดง "[ตัวอย่าง]"
- [ ] ราคา (รวมราคาผู้ใหญ่) อัตรา GP ตาราง ATK ค่าความยาก (หัวข้อหลังบ้านยังเขียน "ค่าจำลอง")
- [ ] คำถามโบนัสของการ์ด ≥ 10 ข้อในฤดูกาล (เกมสำรอง fb_quiz ใช้คำถามเหล่านี้)
- [ ] รายการไอเท็มของเกมภูมิปัญญา (สถานี 4) จากนักพฤกษศาสตร์
- [ ] ไฟล์เสียง · ไอคอน PWA จริง · ภาพพื้นหลัง hero · ภาพที่ `handoff/assets/ASSETS-STATUS.md` ระบุว่าเป็นตัวชั่วคราว
- [ ] นโยบาย: ตัดผลเล่นผิดปกติต้องคืน GP ไหม · คืนเงินต้องหัก GP ไหม · ชนะดวลเพราะอีกฝ่ายออกได้ GP ไหม · ใครอนุมัติการ์ดได้ · เผยแพร่ฤดูกาลทันทีหรือรอวันเริ่ม · 2FA พนักงาน · ปุ่ม "ครูไม่เล่น" · วิธีแจกรางวัลอันดับ
