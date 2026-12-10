# migrations

ไฟล์เปลี่ยนโครงสร้างหลังเปิดใช้งานแล้ว ตั้งชื่อ `NNN_คำอธิบาย.sql` เรียงเลข เช่น `002_add_badges.sql`

แต่ละไฟล์:
1. มีแค่คำสั่งที่เปลี่ยน (`ALTER TABLE`, `CREATE TABLE`, `INSERT` ค่าตั้งใหม่)
2. ปิดท้ายด้วย `INSERT INTO schema_version (version) VALUES ('1.0.1');`
3. ต้องใช้ได้ทั้ง MariaDB 10.4+ (XAMPP) และ MySQL 8.0.16+
4. แก้ `schema.sql` ให้ตรงด้วย เพื่อให้การติดตั้งใหม่ได้โครงสร้างล่าสุด

รันบน server: `mysql -u root -p botanic_card_quest < database/migrations/002_xxx.sql` ก่อนอัป API เวอร์ชันใหม่

`001` = `schema.sql` เวอร์ชัน 1.0.0
