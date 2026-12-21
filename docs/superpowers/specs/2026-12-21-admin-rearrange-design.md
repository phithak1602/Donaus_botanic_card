# Back office rearranged: one topic, one place

Approved by the owner on 2026-12-21 from a clickable mockup of 42 screens. This file is the text form of that mockup; where the two differ, the mockup's screen wins for looks and this file wins for behaviour.

## Why
Staff could not tell what to look at first: every text had the same size, the same number appeared in several places, and settings of one topic were spread over several pages. Each topic now has exactly one page, and each page has one thing that stands out.

## Everywhere
- Menu: **งานประจำวัน** (ภาพรวม, สถิติ, ผู้เล่น, เรื่องที่ต้องตรวจ with a red count, ความเห็นผู้เล่น) and **ตั้งค่าเกม** (สถานีและเกม, การ์ดและฤดูกาล, ร้านค้าและของรางวัล, ตั้งค่าระบบ). Finance leaves the menu while the game is free; its page stays at its address for role admin.
- Brand line "สำหรับพนักงาน". Account at the bottom, round red sign-out icon button to the right of the name. No search box and no bell above the page.
- Page header: title on the left; on the right only "21 ธ.ค. 2569 อัปเดต 11:22 น." and a round help button. No subtitle, no other button.
- The help button starts a short tour of that page. The tour of the overview opens by itself the first time a staff account signs in on a device.
- Tabs are attached to the white panel below them. The open tab is kept in the address (`?tab=`).
- Type: page title 36/800, focal number 60/800, panel title 22/800, menu group 18/800, tab 18/700, body 16/400, caption 14/400, key cells 700. Panels radius 20, padding 28, no border, no shadow.
- Roles: garden staff (`staff`) may do everything except **score thresholds** (the `step_rules` of a game) and **points and card power** (`gp_rate`, `redeem`, `gp_sources`, `atk_table`), prices and finance; those stay with `admin` (the tester). The rule is enforced at the endpoint.

## Pages
1. **ภาพรวม**: number strip (players today; playing now; finished 10 stations; satisfaction with a star; discounts used). Tabs ต้องดูแล (crowded stations and camera problems first, then scores and names to review; each row has one button that goes to the page that fixes it) and ผู้เล่นวันนี้.
2. **สถิติ** (new, `/admin/stats`): date-range picker, players per day, starts per hour, table per station (players, there now, average step, share on the fallback game). "There now" counts each person only at the station scanned last. Red: crowded, average step under 5, fallback share at the camera-issue threshold.
3. **ผู้เล่น**: strip; tabs เล่นวันนี้ / ทั้งหมด; search by phone or nickname; three-dot menu per row (ออกรหัสชั่วคราว, ปรับแต้ม GP); check boxes and "ลบผู้เล่น" with a reason; numbered pages with first, last and jump.
4. **เรื่องที่ต้องตรวจ**: strip; tabs คะแนนผิดปกติ / ชื่อที่ถูกรายงาน / ตรวจแล้ว; short reason such as "จบใน 4 วินาที"; buttons ยืนยันคะแนน / ตัดคะแนน and ชื่อนี้ใช้ได้ / เปลี่ยนเป็นชื่อสุ่ม. Changing a name shows the new name (can be drawn again) and the message the player will read. The player sees the notice once, on the home page or the map, never inside a game, in three languages, with ใช้ชื่อนี้ / ตั้งชื่อเอง. It never says who reported.
5. **ความเห็นผู้เล่น**: rating summary as in food apps, date range, star chips, lowest first, paged.
6. **สถานีและเกม**: tabs สถานี and พิกัด. Stations with a problem on top, fallback switch, แก้ opens the station: tab รายละเอียดเกม (title, tip, three rules with picture and "ห้าม" mark, mascot, house name, three plant lines; per language; live preview; publish) and tab ความยาก (time and difficulty, thresholds read-only for staff). A coordinate is one field that accepts what Google Maps copies.
7. **การ์ดและฤดูกาล**: no approval step. A card is รอข้อมูล or ข้อมูลครบ, computed from its content; the season can be published when all cards are complete. The edit form sits beside the list.
8. **ร้านค้าและของรางวัล**: tabs ของรางวัลแลกด้วย GP (first), ร้านค้า, รางวัลอันดับ; the two charts and the date range stay above the tabs' table. Rewards and shops have an on/off switch and a three-dot menu. A reward can be deleted (hidden for good, history kept); a shop cannot, only paused.
9. **ตั้งค่าระบบ**: tabs ภาษา, เอกสารและใบเสร็จ, การเตือน, ประวัติการแก้; แต้มและพลังการ์ด for role admin only. Prices and opening hours are not shown.

## Wallpaper rewards
A reward of kind `wallpaper` has a file (PNG or JPG, at most 5 MB, portrait). Without a file it cannot be switched on and players do not see it. The player confirms once, GP is taken in the same transaction and the picture can be saved at once and again later for free. The redemption keeps the file it was redeemed with, also after staff change or delete the reward. The file is served only to its owner. Other rewards still show a QR code to the shop.

## Not in scope
Opening hours, prices, finance changes, new roles, new mascots.
