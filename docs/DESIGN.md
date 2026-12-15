# Load and size notes

This file holds the numbers behind design choices that cost bandwidth, storage or server load. A change that moves one of these numbers updates it here.

## How-to-play video (`/howto`)

Reached from QR "01" on the Green Quest poster at the garden entrance.

| Item | Value |
|---|---|
| File | `frontend/src/assets/video/howto-th.mp4`, served as `/assets/howto-th-[hash].mp4` |
| Format | H.264 High, 720x1280, 25 fps, no audio, faststart |
| Length | 75 s |
| Size | 2.7 MB (about 286 kb/s) |
| Poster | `howto-th-poster.webp`, 13 KB |
| Cache | nginx `/assets/`: `public, max-age=31536000, immutable`. A phone that played it once does not download it again until the file changes (new hash). |
| Preload | `preload="none"`: opening the page costs the page and the 13 KB poster; the video downloads only when the visitor presses play. |
| Service worker | Not precached (workbox `globPatterns` does not include mp4), so installing the app does not pull the video. |

Bandwidth, worst case (every scan presses play and watches to the end, no repeat visitors):

| Scans per day | Per day | Per 30 days |
|---|---|---|
| 300 | 0.8 GB | 24 GB |
| 1,000 | 2.7 GB | 81 GB |
| 3,000 | 8.1 GB | 243 GB |

The owner chose to host the video on the game server (2026-12-15). If monthly transfer approaches the VPS quota, move the file to an external video host and change only the `src` of the video on `/howto`; the QR keeps pointing at `/howto`.
