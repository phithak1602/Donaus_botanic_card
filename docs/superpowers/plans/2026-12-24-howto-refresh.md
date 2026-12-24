# How-to video and guide refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A new Thai how-to video for `/howto` and an illustrated player guide, both matching the game on main (c749116).

**Spec:** docs/superpowers/specs/2026-12-24-howto-refresh-design.md

**Work folder:** `C:\Users\Honey\Videos\Botanic-howto\` (`_work\` holds scripts, raw recordings, audio), reusing
`C:\Users\Honey\Videos\Botanic-tree-guide\_work\` (stage, tap rings, highlight boxes, assemble with ffmpeg + mix.py + sfx.py).

## Global Constraints
- Frame 1080x1920 master, app copy 720x1280. Nothing readable above y 260; 50 px side crop; nothing at x >= 900 for
  y 950 to 1770; nothing readable at y >= 1720. Brand row y ~300, step title y ~400, subtitle box bottom edge y 1680
  with side margins >= 160, phone 390x844 at scale 1.185 (462x1000) from y 470.
- Subtitle = the narration line, the only place it appears. Bold Prompt 800 with a dark outline. Thai words never break.
- Narration `th-TH-NiwatNeural`; music `D:\Intern\Botanic\Sunlight_on_the_Leaves.mp3` at 0.10.
- Free play wording only. No GP amounts or tree prices in narration or titles.
- Record from `http://localhost:5391/<route>?fixture=design` (games with `&visual=1`), never `/lab/*`.
- Fixture edits are temporary and reverted with `git checkout` of the fixture files before any commit.
- Repo commits: English "Area: behaviour", no AI attribution; push and merge only after the user says yes.

## Narration (one line per segment, subtitle text = the line)

| key | title (y 400) | line |
|---|---|---|
| intro | - | ล่าการ์ดพฤกษ์ เกมเดินสำรวจสวน มาดูวิธีเล่นกัน |
| s1 | ขั้น 1 จาก 8 เริ่มเล่นฟรี | ขั้นที่หนึ่ง กดเล่นเลย เลือกระดับความยาก แล้วสมัครด้วยชื่อเล่น เบอร์โทร และพินหกหลัก ช่วงเปิดตัวเล่นฟรี |
| s2 | ขั้น 2 จาก 8 เดินตามแผนที่ | ขั้นที่สอง เปิดกล้องกับตำแหน่ง แล้วเดินตามแผนที่ไปทีละสถานี แตะลูกศรเพื่อดูว่าต้องหันไปทางไหน |
| s3 | ขั้น 3 จาก 8 สแกน QR | ขั้นที่สาม ถึงโรงเรือนแล้ว กดสแกนในเกม ส่องคิวอาร์ที่ป้ายหน้าสถานี สแกนไม่ได้ก็พิมพ์รหัสแทน |
| s4 | ขั้น 4 จาก 8 เล่นมินิเกม | ขั้นที่สี่ เล่นมินิเกมของสถานีนั้น ยิ่งเล่นเก่ง การ์ดยิ่งแรง |
| s5 | ขั้น 5 จาก 8 รับการ์ดและแต้ม | ขั้นที่ห้า รับการ์ดพืชกับแต้มจีพี ตอบคำถามท้ายการ์ดได้แต้มเพิ่ม อยากได้การ์ดแรงขึ้น เล่นซ้ำได้วันละสามครั้ง |
| s6 | ขั้น 6 จาก 8 ดวลการ์ด | ขั้นที่หก ดวลการ์ดกับเพื่อนหรือสุ่มคู่ ใบไหนพลังสูงกว่าชนะตานั้น ชนะแล้วได้แต้ม และไต่แรงก์ |
| s7 | ขั้น 7 จาก 8 แลกรางวัล | ขั้นที่เจ็ด ใช้แต้มจีพีแลกส่วนลดร้านในสวน หรือแลกต้นไม้ แล้วให้พนักงานสแกนคิวอาร์ ต้นไม้รับที่ซุ้มกิจกรรม |
| s8 | ขั้น 8 จาก 8 เล่นครบ 10 สถานี | ขั้นที่แปด เดินครบสิบสถานี รับโบนัส แล้วบอกความเห็นสั้น ๆ รับแต้มเพิ่มอีก |
| outro | - | สะสมการ์ด ดวลกับเพื่อน แลกต้นไม้กลับบ้าน ลุยเลย |

## Review Focus
- A narration line longer than its shots: the segment length follows the voice (voice + 0.6 s), shots are held or cut to fit.
- Longest subtitle (s7) must wrap upward inside the box, never past y 1680 or into x >= 900 below y 950.
- Fixture screens that still show paid play, "GP = baht" or a sold-out tree.
- Pronunciation of "จีพี", "คิวอาร์", "พิน", "แรงก์".
- `howto.test.tsx` imports the asset; it must still pass.

### Task 1: Fixtures for the shots (temporary)
- [ ] `_work\fixture.mjs` patches in the worktree: settings `free_play: true`; orders `method: 'free'`; rewards adds the tree
  reward (from the tree video's fixture.mjs); play result shows today's GP. Re-shoot the recon pages; Expected: no "฿", no
  "จ่ายแล้ว", a tree tile on `/rewards`.

### Task 2: Narration audio
- [ ] `_work\narration.json` from the table; edge-tts one mp3 per key; print durations. Expected: every clip exists and is
  under 11 s; listen-check the words in Review Focus.

### Task 3: Record
- [ ] `_work\stage.html` + `rec.cjs` from the tree video, with the new layout (brand row, title, phone, bottom subtitle).
  Each segment lasts its clip + 0.6 s; subtitles drawn live in the stage. Dry run with stills first.
- [ ] Zone check: stills of the longest and a short subtitle with the zones drawn in red. Expected: nothing readable in a zone.

### Task 4: Assemble and check
- [ ] Intro and outro cards, crossfades, narration + music mix, encode 1080x1920 master and 720x1280 app copy, poster webp.
  Expected: ffprobe h264 + aac, audio and video lengths equal within 0.1 s, app copy about 5 MB.
- [ ] Contact sheet looked at frame by frame.

### Task 5: Ship to the repo branch
- [ ] Replace `frontend/src/assets/video/howto-th.mp4` and `howto-th-poster.webp`; revert fixtures; run
  `npx vitest run src/pages/player/HowTo`; Expected: PASS. Commit `HowTo: video matches the game today (8 steps, free play, trees, duel ranks)`.

### Task 6: Illustrated guide
- [ ] Screenshots of the 8 steps at 390x844 2x into `print-kit\img\howto\`.
- [ ] `build.mjs`: replace `guide1` and `guide2` with 2 pages of 4 illustrated steps and the updated notes; add a guide-only output.
  Run `node build.mjs`; Expected: docW 794, overflow [], broken [], wide []. Render guide pages to PNG and look.
