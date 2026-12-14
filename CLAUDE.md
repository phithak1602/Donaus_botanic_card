เอกสาร ภาพ และไฟล์ดีไซน์ทั้งหมดอยู่ในโฟลเดอร์ handoff/ ทุก path ในไฟล์นี้ให้อ่านว่าอยู่ใต้ handoff/ (ยกเว้นโค้ดของโปรเจกต์ที่อยู่ที่ราก)

# Botanic Card Quest · คำสั่งสำหรับทีมพัฒนา (Claude Code)

เว็บแอปเกมเดินสำรวจของสวนพฤกษศาสตร์สมเด็จพระนางเจ้าสิริกิติ์ (องค์การสวนพฤกษศาสตร์) ผู้เล่นจ่ายค่าเล่น เดินครบ 10 โรงเรือน สแกน QR เล่นมินิเกม ได้การ์ดพืชกับแต้ม GP ใช้ดวลการ์ดและแลกส่วนลดร้านในสวน รองรับ 3 ภาษา ไทย อังกฤษ จีน

## Tech stack (กำหนดแล้ว ห้ามเปลี่ยนเอง)

- **Frontend**: React + TypeScript + Vite → build เป็น `frontend/dist` (อัปขึ้น server แค่ dist) · React Router (SPA) · PWA
- **เกม**: หนึ่งเกมหนึ่งโฟลเดอร์ใน `frontend/src/games/<gameId>/` ทดสอบทีละเกมได้ใน Game Lab `/lab/<gameId>` โดยไม่ต้องมี backend
- **Backend**: Node.js (LTS) + TypeScript + Express + Socket.IO → bundle ด้วย esbuild เป็น `backend/dist/server.js` · รันด้วย **pm2** (`ecosystem.config.cjs`, process เดียว) · ค่าตั้งทั้งหมด (IP, port, DB, คีย์) อยู่ใน **`.env`**
- **Database**: **MySQL** · dev ใช้ **XAMPP** · ขึ้น server ด้วยการ export `.sql` แล้ว import · ใช้ `database/schema.sql` + `database/seed.sql` ที่ให้มา (ทดสอบแล้วกับ MariaDB และ MySQL 8) · เขียน SQL ให้ใช้ได้ทั้ง MariaDB 10.4+ และ MySQL 8.0.16+
- ไม่ใช้ Redis, ไม่ใช้ ORM ที่ต้องมี migration engine ของตัวเอง (ใช้ `mysql2` + SQL ตรง หรือ query builder เบา ๆ อย่าง Kysely ได้)

## อ่านก่อนเริ่ม (ตามลำดับ)

1. `docs/01-scope-and-stack.md` ขอบเขต stack โครงโปรเจกต์ โครงสร้างเกมและ Game Lab
2. `docs/13-deploy.md` เครื่อง dev (XAMPP) การ build และการขึ้น server (dist + pm2 + .env + MySQL)
3. `docs/03-flows.md` flow ของผู้เล่น สถานะต่าง ๆ
4. `docs/04-rules.md` กติกาเกมทั้งหมด
5. `docs/02-screens.md` ทุกหน้า + route + ภาพ + ไฟล์ดีไซน์
6. `docs/05-minigames.md` มินิเกม 19 เกม และค่าความยาก 3 ระดับ
7. `docs/06-data-model.md` + `database/schema.sql`, `docs/07-api.md`
8. `docs/08-staff-and-admin.md`, `docs/09-i18n-and-a11y.md`, `docs/10-design-system.md`
9. `docs/11-prototype-only-and-open-items.md` สิ่งที่ห้ามใส่ในโค้ดจริง และเรื่องที่ยังรอคำตอบ
10. `docs/12-build-plan.md` ลำดับงานและเกณฑ์ว่า "เสร็จ"

เริ่มโปรเจกต์โดยคัดลอกไฟล์จาก `templates/` ไปไว้ตามตำแหน่งในโครงโปรเจกต์ (01) ถ้าเอกสารใน `docs/` ขัดกับ `reference/GDD_v0.3.md` ให้ยึด GDD v0.3 และแจ้งผู้ดูแล ถ้า v0.3 ไม่ได้พูดถึง ให้ยึด `reference/GDD_v0.2.pdf`

## วิธีใช้ไฟล์ดีไซน์

- `design/screenshots/*.webp` ภาพหน้าจอจริงของทุกหน้า (มือถือ 390×844, หลังบ้าน 1440 กว้าง) ใช้เทียบความเหมือน
- `design/screens/*.dc.html` ต้นฉบับจาก Claude Design **รันตรง ๆ ไม่ได้** ใช้อ่านค่า:
  - markup และ inline style = layout สี ขนาด เงา ระยะ ที่ต้องทำตาม (แปลงเป็น component + CSS ของโปรเจกต์)
  - `<helmet>` = ฟอนต์และ `@keyframes`
  - `static L10N = { key: [th, en, zh] }` = ข้อความ (รวมไว้แล้วใน `i18n/*.json`)
  - `class Component` = state และพฤติกรรม UI ข้อมูลในนั้นเป็นข้อมูลตัวอย่าง ให้ดึงจาก API แทน
  - `<dc-import name="X" a-b="...">` = ใช้คอมโพเนนต์ X (prop kebab-case → camelCase)
- **การ์ดพืช: ใช้ template ของเจ้าของโปรเจกต์ใน `handoff/card-template/` แทน PlantCard ในดีไซน์** (หน้าตาการ์ดยึด template, ตำแหน่ง/ขนาด/แอนิเมชันรอบการ์ดยึดดีไซน์) ดูขั้นตอน C ใน `PROMPTS.md`
- `assets/images/*.webp` ภาพทั้งหมด → `frontend/public/assets/images/` · **ภาพไหนเป็นตัวชั่วคราวหรือยังไม่มี ดู `assets/ASSETS-STATUS.md`** ห้ามเว้นช่องภาพว่าง ใช้ตัวแทนตามตารางนั้น และอ้างภาพผ่าน `frontend/src/assets/manifest.ts` ที่เดียว
- ข้อความ UI มาจาก `i18n/{th,en,zh}.json` เท่านั้น (→ `frontend/public/locales/`) ยกเว้นหน้าร้านค้าและหลังบ้านที่เป็นภาษาไทยอย่างเดียว
- คีย์ที่ `strings.csv` คอลัมน์ `sample_values` = `number` มีตัวเลขตัวอย่างในประโยค ให้ทำเป็นคีย์ที่มีตัวแปร `{{...}}` ครบ 3 ภาษา ส่วน `user_data` เป็นข้อมูลผู้ใช้ ให้ดึงจาก API (ดู docs/09)

## หลักที่ห้ามพลาด

- **Server เป็นคนคิดคะแนน** ฟังก์ชันกติกาอยู่ใน `shared/` ใช้ร่วมกันทั้ง server และ Game Lab
- **ทุกการเปลี่ยน GP ลง `gp_ledger`** ใน transaction เดียวกับเหตุการณ์ที่ทำให้เกิดแต้ม ไม่แก้ยอดตรง
- **ตัวเลขทางธุรกิจอยู่ในตาราง `settings`** (ราคา อัตรา GP ตาราง ATK ค่าความยาก) ไม่ฝังในโค้ด
- **เกมไม่เรียก API เอง** รับ props แล้วส่งผลผ่าน `onEnd` เท่านั้น
- **ทุกเกมที่ใช้กล้องต้องมีเกมสำรอง** และสลับให้อัตโนมัติ
- **ใช้ได้แบบออฟไลน์**: Service Worker + IndexedDB เก็บผลเกมแล้วส่งเมื่อออนไลน์
- **เวลาในฐานข้อมูลเป็น UTC** กติกาเรื่อง "วันนี้" ใช้เวลา Asia/Bangkok
- **ค่าที่ต่างกันระหว่างเครื่องอยู่ใน `.env` (server) หรือ `config.js` (เว็บ)** ห้าม hardcode IP/URL/รหัสผ่าน และห้าม commit `.env`
- **ห้าม import ไฟล์ .sql ทั้งก้อนทับฐานข้อมูลที่เปิดใช้แล้ว** การเปลี่ยนโครงสร้างต้องเป็นไฟล์ใน `database/migrations/`
- มือถือก่อน กว้างสูงสุด 480px ใช้ `100dvh` ปุ่มสูง ≥ 48px ตัวอักษร ≥ 16px
- เด็กต่ำกว่า 15 ปีต้องมีความยินยอมผู้ปกครอง (PDPA) แสดงแค่ชื่อเล่นบนอันดับ
- ห้ามใส่ปุ่ม/ลิงก์ "ต้นแบบ:" จากดีไซน์ในโค้ดจริง

## ขั้นตอนทำงาน

- ทำตามระยะใน `docs/12-build-plan.md` จบแต่ละระยะต้องผ่านเกณฑ์ก่อนไปต่อ
- เขียน unit test ให้กติกาทุกข้อใน `docs/04-rules.md` และ `logic.ts` ของทุกเกม
- ทุกเกมต้องเล่นจบได้ใน Game Lab ทั้ง 3 ระดับก่อนต่อเข้ากับ API
- เจอเรื่องที่เอกสารไม่ได้บอก ให้เลือกทางที่ปลอดภัย/เรียบง่าย จดไว้ใน `DECISIONS.md` แล้วแจ้ง ห้ามเดากติกาเกมเอง
- ค่าใน `docs/11` ส่วน "ยังรอคำตอบ" ให้ทำเป็นค่าตั้งได้ ไม่ต้องรอ
