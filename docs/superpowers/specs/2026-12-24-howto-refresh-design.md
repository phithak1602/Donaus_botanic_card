# How-to video and player guide refresh (2026-12-24)

## Intent
The owner asked for a how-to-play clip and an illustrated guide, and chose to update the existing ones so they match
the game as it is today. Audience: players (visitors, students) before and during a visit.

What is out of date in the live `/howto` video (`frontend/src/assets/video/howto-th.mp4`, 92.4 s, 7 steps, 2026-12-16)
and the print kit guide pages (`D:\Intern\Botanic\print-kit\build.mjs`, pages "คู่มือการเล่น", "ได้การ์ดแล้วทำอะไรต่อ"):
- sign-up is nickname, phone and a 6-digit PIN (the guide still says OTP);
- results pay more GP, replays pay full GP up to 3 times a station a day;
- the rewards page changed: no "GP = baht" line, shop discounts and a tree for GP;
- duels have 5 ranks and season / all-time boards;
- a short review after finishing gives GP;
- the video's caption card sits at the top and repeats the narration, which breaks the vertical-video rule of 2026-12-22.

## Approaches
- A. Patch the old video: swap the out-of-date shots, keep the old caption cards. Cheap, but keeps the layout that
  breaks the safe-zone and one-place-subtitle rules.
- B. Re-make it with the pipeline built for the tree hand-over video (live app in fixture mode inside a phone frame,
  tap rings, highlight boxes, ffmpeg assembly), new safe-zone layout, Thai narration. Picked (my call, the owner
  handed over the how): it matches the game and the rules, and the pipeline exists.

## Video design
- 1080x1920 master, delivered to the app at 720x1280 (the current file size class, about 5 MB, H.264 CRF ~27,
  +faststart). Poster `howto-th-poster.webp` re-made from the intro frame.
- Layout in 1080x1920: brand row "Botanic Card Quest" centred around y 300; step title "ขั้น N จาก 8" plus a 2 to 4 word
  name around y 400; phone frame 390x844 scaled to about 462x1000 from y 470; subtitle box anchored at the bottom
  (bottom edge y 1680, side margins 160) in a bold display font with a dark outline. Nothing readable above y 260,
  nothing at x >= 900 between y 950 and 1770, no logo bottom right.
- What is said appears only in the bottom subtitle. The step title is a short chapter name, not the spoken line.
- Narration: edge-tts `th-TH-NiwatNeural` (owner's pick 2026-12-16), music `D:\Intern\Botanic\Sunlight_on_the_Leaves.mp3`
  at volume 0.10 (owner said 0.16 was too loud).
- Free play wording only: "รับบัตรเล่นฟรี", never a price or "ซื้อ".
- No volatile numbers in narration or titles (GP per play, tree price): the GP boost is temporary and the tree price
  moves daily. Screens show whatever the fixture shows; fixtures are set to today's production values for the shots.
- Steps (Thai narration drafted in the plan): intro; 1 รับบัตรเล่นฟรีและสมัคร; 2 แผนที่ 10 สถานี; 3 สแกน QR;
  4 เล่นมินิเกม; 5 รับการ์ดและแต้ม GP (เล่นซ้ำได้); 6 ดวลการ์ดและไต่แรงก์; 7 แลกรางวัล ส่วนลดหรือต้นไม้;
  8 เล่นครบ 10 สถานี รับโบนัส ตอบรีวิว; outro. About 100 to 115 s.
- Recorded from the app on main in fixture mode (`?fixture=design`), never from `/lab/*`. Temporary fixture edits for the
  shots are not committed.

## Guide design
- Rewrite the two guide pages of the print kit as an illustrated guide: one phone screenshot per step (the same 8 steps,
  taken from the same fixture session at 390x844, 2x), a heading and two short lines each, 4 steps a page, plus the
  "ข้อควรรู้" notes updated. The rest of the kit (poster, mascots, game list, signs, mission sheets) is unchanged.
- Output: the full kit `bcq-print-kit.pdf` rebuilt, and a guide-only `bcq-howto-guide.pdf` from the same pages.
- Builder checks stay as today: docW 794, no overflow, no broken image, nothing in the 55 px side margins.

## Delivery
- Video and poster replace the files in the repo on branch `howto-refresh`; PR merges deploy production, so ask first.
- Print kit stays outside the repo.

## Non-goals
English and Chinese narration; changes to the `/howto` page layout; a new poster QR.
