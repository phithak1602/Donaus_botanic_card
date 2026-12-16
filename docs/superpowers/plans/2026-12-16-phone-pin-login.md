# Phone + PIN sign-in Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace SMS OTP sign-in and sign-up with phone number + 6-digit PIN, with staff-issued temporary codes for forgotten PINs.

**Architecture:** A new `phone_pins` table (one row per phone) holds the PIN hash, the per-phone lock and a temp code hash. A new `backend/src/modules/auth/pin.ts` service owns PIN rules and lock logic; `auth/index.ts` swaps `/auth/otp` + `/auth/verify` for `/auth/pin/*` and keeps the existing `new` / `session` / `choose` + `bcq_pending` flow. A staff page `/admin/players` searches one phone and issues a temp code.

**Tech Stack:** Express + mysql2 + zod + bcryptjs (backend), vitest + supertest on MySQL 8 test DB, React 19 + react-query + vitest (frontend), shared types in `@bcq/shared`.

**Spec:** `docs/superpowers/specs/2026-12-16-phone-pin-login-design.md`

## Global Constraints

- PIN: exactly 6 digits; reject all-same digits and ascending/descending runs (`123456`, `654321`, `012345`, `987654`, wrap-around not counted). Error `PIN_WEAK`.
- Lock layer 1: phone+IP, 5 failures per 15 min → 15 min lock (in-memory `limiter`, skipSuccessfulRequests-style counting of failures only).
- Lock layer 2: per phone from any IP, 20 failures within 1 h → `locked_until = now + 1 h` in `phone_pins`; a correct PIN resets `failed_attempts` to 0.
- Temp code: 6 digits, valid 15 minutes, single use, stored only as bcrypt hash.
- Constants live in server code next to the old `OTP_*` ones and are written in `DECISIONS.md`.
- Error codes: `PIN_INVALID`, `PIN_LOCKED` (details `{ locked_until }`), `PIN_WEAK`, `PIN_NOT_SET`, `PHONE_TAKEN`, `PIN_MISMATCH` (frontend only, confirm field), `APP_UPDATED` (410 from `/auth/otp`, `/auth/verify`).
- Never set a PIN for a phone that already has players from an unauthenticated request without a valid temp code.
- `requirePlayer` and offline result sync are unchanged; the legacy "set PIN" gate is frontend-only on MapScreen and Mode.
- Stop writing `users.phone_verified_at`; keep the column.
- Deleting the last player of a phone deletes its `phone_pins` row in the same transaction.
- Admin page Thai only; player strings in th/en/zh via `frontend/src/i18n/extra/*.json` then `npm run i18n`.
- New files: no comments, double quotes, 2-space indent, semicolons. Old files keep their style. No `any` in new code, no emoji, no native widgets, no "·", no card inside a card, no layout shift (error text in reserved space).
- Commit messages English "Area: behaviour", no prefixes, no AI attribution.

## Review Focus

1. Phone typed with spaces/dashes or `+66` must hit the same `phone_pins` row as `users.phone` → always `normalisePhone` before any lookup (test: register with `081-234-5678`, verify with `0812345678`).
2. Two family members on one phone, PIN set by the first → the second device signs in with the same PIN and gets `choose` (test in auth-pin).
3. A stale pending cookie from a temp code must not let `/auth/pin/set` run after the 10 min pending TTL or twice (test: second `/auth/pin/set` with same cookie → 401/400 `NO_PENDING`).
4. Old web build still open after deploy calls `/auth/otp` → 410 `APP_UPDATED`, frontend maps unknown codes to the generic message (test in auth-pin).
5. Admin search with a malformed phone → 400 `PHONE_INVALID`, never a 500 or a list (test in admin-players).

---

### Task 1: Migration, schema and PIN service

**Files:**
- Create: `database/migrations/016_phone_pins.sql`
- Modify: `database/schema.sql` (add `phone_pins` after `otp_codes`)
- Create: `backend/src/modules/auth/pin.ts`
- Test: `backend/test/pin-rules.test.ts` (pure, no DB)
- Modify: `backend/test/helpers.ts` (add `phone_pins` to `PLAYER_TABLES`)

**Interfaces:**
- Produces:
  - `PIN_LENGTH = 6`, `PIN_LOCK_PER_PHONE = 20`, `PIN_LOCK_WINDOW_MINUTES = 60`, `PIN_LOCK_MINUTES = 60`, `PIN_IP_LIMIT = 5`, `PIN_IP_WINDOW_MINUTES = 15`, `TEMP_CODE_TTL_MINUTES = 15`
  - `isWeakPin(pin: string): boolean`
  - `assertStrongPin(pin: string): void` throws `bad('PIN_WEAK')`
  - `getPinRow(db, phone): Promise<PinRow | null>` with `PinRow = { phone; pin_hash: string | null; failed_attempts: number; locked_until: Date | null; temp_code_hash: string | null; temp_expires_at: Date | null }`
  - `checkPin(conn, phone, pin, at): Promise<'ok' | 'temp' | 'PIN_INVALID' | 'PIN_NOT_SET' | 'PIN_LOCKED'>` (locks row FOR UPDATE, counts failures, resets on success, consumes temp code on match)
  - `setPinHash(conn, phone, pin, at): Promise<void>` (upsert, clears temp + lock)
  - `issueTempCode(conn, phone, at): Promise<{ code: string; expires_at: Date }>`

- [ ] Step 1: Write `pin-rules.test.ts`: `isWeakPin` true for `000000`, `111111`, `123456`, `654321`, `012345`, `987654`; false for `135790`, `482100`, `112233`. `assertStrongPin('123456')` throws with code `PIN_WEAK`.
- [ ] Step 2: Run `npx vitest run test/pin-rules.test.ts` in `backend` → FAIL (module missing).
- [ ] Step 3: Write the migration + schema table exactly as the spec (`phone VARCHAR(20) PRIMARY KEY`, `pin_hash VARCHAR(255) NULL`, `failed_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0`, `first_failed_at DATETIME(3) NULL`, `locked_until DATETIME(3) NULL`, `temp_code_hash VARCHAR(255) NULL`, `temp_expires_at DATETIME(3) NULL`, `updated_at DATETIME(3) NOT NULL`, InnoDB utf8mb4). `first_failed_at` starts the 1 h window. Implement `pin.ts` (bcrypt cost 10 for PIN, 8 for temp code).
- [ ] Step 4: Run test → PASS. Commit `Auth: phone_pins table and PIN rules`.

### Task 2: PIN auth endpoints replace OTP

**Files:**
- Modify: `backend/src/modules/auth/index.ts` (remove `/auth/otp` body, `/auth/verify` body; both answer 410 `APP_UPDATED`; add `/auth/pin/register`, `/auth/pin/verify`, `/auth/pin/set`; `startSession` stops writing `phone_verified_at`)
- Modify: `backend/src/lib/auth.ts` (`PendingClaims` gains optional `set_pin?: true`; `setPending(res, phone, opts?)`)
- Modify: `shared/src/api.ts` (`PinRegisterRequest`, `PinVerifyRequest`, `PinSetRequest`, `VerifyResponse` gains `{ kind: 'set_pin' }`; `Me.has_pin: boolean`)
- Modify: `backend/src/modules/users/service.ts` (`toMe` fills `has_pin`)
- Modify: `backend/test/helpers.ts` (`pinVerify(agent, phone, pin, intent)`, `signUp` uses `/auth/pin/register`, `TEST_PIN = '482913'`; remove `otpVerify`)
- Test: `backend/test/auth-pin.test.ts`; update `auth.test.ts`, `users.test.ts`, `checkins.test.ts` callers

**Interfaces:**
- Consumes Task 1.
- Produces endpoints per spec table; `VerifyResponse` union `session | choose | new | set_pin`.

- [ ] Step 1: Write `auth-pin.test.ts` covering, each its own `it`:
  - register new phone → 200 `{kind:'new'}` + `bcq_pending`, then `POST /api/users` works.
  - register weak PIN → 400 `PIN_WEAK`.
  - register phone with players + PIN → 409 `PHONE_TAKEN`; phone with players, no PIN → 409 `PHONE_TAKEN`.
  - register phone with PIN, no players, same PIN → `new`; wrong PIN → 400 `PIN_INVALID`.
  - verify one player → `session`, `phone_verified_at` stays NULL; two players → `choose`; register intent → `choose` with `can_add`.
  - verify phone with players, no PIN → 400 `PIN_NOT_SET`; unknown phone → 400 `PIN_INVALID`.
  - normalisation: register `081-234-5678`, verify `0812345678` → ok.
  - lock layer 1: 5 wrong from one agent → 6th (even correct) 429 `RATE_LIMITED`.
  - lock layer 2: 20 wrong spread over IPs (set `X-Forwarded-For` if trust proxy, else directly bump `failed_attempts` to 19 in DB then one wrong) → 423 `PIN_LOCKED` with `locked_until`; correct PIN while locked → still `PIN_LOCKED`.
  - correct PIN resets `failed_attempts` to 0.
  - temp code: verify returns `{kind:'set_pin'}`; `/auth/pin/set` weak → `PIN_WEAK`; strong → `session`; second use of temp code → `PIN_INVALID`; expired (clock +16 min) → `PIN_INVALID`; `/auth/pin/set` without set-pin pending → 401 `NO_PENDING`.
  - `/auth/otp` and `/auth/verify` → 410 `APP_UPDATED`.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Implement. HTTP statuses: `PIN_INVALID`/`PIN_NOT_SET`/`PIN_WEAK` 400, `PHONE_TAKEN` 409, `PIN_LOCKED` 423, `APP_UPDATED` 410. Layer 1 limiter key `pin:${phone}:${ip}`, counts only failed responses (`skipSuccessfulRequests: true` if `limiter` supports it, otherwise extend `limiter`).
- [ ] Step 4: Migrate old tests from `otpVerify` to `pinVerify`/`signUp`; delete OTP-only tests (SMS send, OTP expiry/attempts, dev_code). Change the two `phone_verified_at` asserts to expect NULL.
- [ ] Step 5: Run full backend suite → PASS. Commit `Auth: sign in with phone and PIN instead of SMS OTP`.

### Task 3: `/me/pin`, account deletion and admin endpoints

**Files:**
- Modify: `backend/src/modules/me/index.ts` (`POST /me/pin`)
- Modify: `backend/src/modules/users/index.ts` (`DELETE /me` deletes `phone_pins` row when no other player remains)
- Create: `backend/src/modules/admin/players.ts`, register in `admin/index.ts`
- Modify: `shared/src/api.ts` (`SetMyPinRequest`, `AdminPlayerLookup`, `AdminPinResetResponse`)
- Test: `backend/test/me-pin.test.ts`, `backend/test/admin-players.test.ts`, extend `users.test.ts`

**Interfaces:**
- `AdminPlayerLookup = { phone_masked: string; pin: 'set' | 'none' | 'locked'; locked_until: string | null; has_pin_row: boolean; players: { nickname: string; age_group: AgeGroup; created_at: string; cards: number }[] }`
- `AdminPinResetResponse = { temp_code: string | null; expires_at: string | null; cleared: boolean }` (`cleared` true and code null when the phone has no players)

- [ ] Step 1: Tests:
  - `/me/pin` legacy (no row) without `current_pin` → 204 and `GET /me` `has_pin` true; with row and no `current_pin` → 400 `PIN_INVALID`; wrong `current_pin` counts toward lock; weak → `PIN_WEAK`; correct change → new PIN signs in, old fails.
  - deleting last player removes `phone_pins` row; deleting one of two keeps it.
  - admin: no staff cookie → 401; staff and admin roles → 200; bad phone → 400 `PHONE_INVALID`; unknown phone → 404 `NOT_FOUND`; lookup returns players and `pin` state; reset returns 6-digit code, clears lock, writes `audit_log` action `player.pin_reset` with masked target and no code in payload; reset on phone with PIN but no players → `cleared: true`, row gone.
- [ ] Step 2: Run → FAIL. Step 3: implement. Step 4: suite → PASS. Commit `Admin: look up a phone and issue a temporary PIN code`.

### Task 4: Frontend API, fixtures and i18n

**Files:**
- Modify: `frontend/src/api/onboarding.ts` (drop `requestOtp`/`verifyOtp`; add `pinRegister`, `pinVerify`, `pinSet`, `setMyPin`)
- Create: `frontend/src/api/adminPlayers.ts` (`useAdminPlayerLookup(phone)`, `useAdminPinReset()`)
- Modify: `frontend/src/api/fixtures/auth.ts` + new `fixtures/adminPlayers.ts` (register in fixture index)
- Modify: `frontend/src/pages/player/Login/signin.ts` KEYS: `PIN_INVALID`, `PIN_LOCKED`, `PIN_WEAK`, `PIN_NOT_SET`, `PHONE_TAKEN`, `RATE_LIMITED`
- Modify: `frontend/src/i18n/extra/auth.json` (or the file holding `login_*`), run `npm run i18n`

Keys (th / en / zh):
- `pin_label` ตั้ง PIN 6 หลัก / Set a 6-digit PIN / 设置6位PIN码
- `pin_confirm_label` ยืนยัน PIN / Confirm PIN / 确认PIN码
- `pin_enter_label` PIN 6 หลัก / 6-digit PIN / 6位PIN码
- `pin_show` แสดง / Show / 显示 ; `pin_hide` ซ่อน / Hide / 隐藏
- `pin_forgot` ลืม PIN? ติดต่อเจ้าหน้าที่ที่เคาน์เตอร์ / Forgot your PIN? Ask staff at the counter / 忘记PIN码？请到柜台找工作人员
- `login_err_pin_invalid` เบอร์หรือ PIN ไม่ถูกต้อง ลองอีกครั้ง / Wrong phone number or PIN. Try again. / 手机号或PIN码不正确，请重试
- `login_err_pin_locked` ใส่ผิดหลายครั้ง ลองใหม่ได้เวลา {{time}} / Too many wrong tries. Try again at {{time}}. / 错误次数过多，请在{{time}}后重试
- `login_err_pin_weak` PIN นี้เดาง่ายเกินไป ห้ามใช้เลขซ้ำหรือเลขเรียง ตั้งใหม่อีกครั้ง / This PIN is too easy to guess. Avoid repeated or sequential digits. / 此PIN码太容易被猜到，请勿使用重复或连续数字
- `login_err_pin_not_set` เบอร์นี้ยังไม่ได้ตั้ง PIN ติดต่อเจ้าหน้าที่ที่เคาน์เตอร์ / This number has no PIN yet. Ask staff at the counter. / 该号码尚未设置PIN码，请到柜台找工作人员
- `login_err_phone_taken` เบอร์นี้มีบัญชีแล้ว เข้าสู่ระบบแทน / This number already has an account. Sign in instead. / 该号码已有账户，请直接登录
- `pin_err_mismatch` PIN สองช่องไม่ตรงกัน / The two PINs do not match / 两次PIN码不一致
- `pin_err_length` ใส่ตัวเลขให้ครบ 6 หลัก / Enter all 6 digits / 请输入6位数字
- `setpin_title` ตั้ง PIN ใหม่ / Set a new PIN / 设置新PIN码
- `setpin_sub` ใช้ PIN นี้เข้าเล่นครั้งต่อไป ทุกคนที่ใช้เบอร์นี้ใช้ PIN เดียวกัน / Use this PIN next time. Everyone on this number shares it. / 下次登录使用此PIN码，同一号码的玩家共用
- `setpin_save` บันทึก PIN / Save PIN / 保存PIN码
- `login_temp_hint` ได้รหัสจากเจ้าหน้าที่? ใส่ในช่อง PIN ได้เลย / Got a code from staff? Type it in the PIN box. / 收到工作人员给的代码？直接输入PIN栏
- `profile_change_pin` เปลี่ยน PIN / Change PIN / 更改PIN码 ; `profile_current_pin` PIN เดิม / Current PIN / 当前PIN码 ; `profile_pin_saved` บันทึก PIN ใหม่แล้ว / New PIN saved / 新PIN码已保存

- [ ] Step 1: Test `signin.test.ts`: `errorKey` maps each new code; Step 2 FAIL; Step 3 implement; Step 4 PASS; commit `Login: PIN API client and strings`.

### Task 5: Player pages

**Files:**
- Create: `frontend/src/components/PinInput.tsx` (6-digit masked input with show/hide button, props `{ id; label; value; onChange; autoComplete: "current-password" | "new-password" | "one-time-code"; error?: string }`, error text in a reserved `min-height` slot)
- Modify: `Login/index.tsx` (phone + PIN, submit → `pinVerify`; `set_pin` → `R.SetPin`; `choose` → existing LoginPick path; error under field; `pin_forgot` + `login_temp_hint` lines)
- Modify: `Register/index.tsx` (replace OTP step with PIN + confirm under phone; skip when coming from LoginPick add-player as today; `PHONE_TAKEN` shows message + link to Login)
- Modify: `LoginPick/index.tsx` (fixture demo call uses `pinVerify`)
- Create: `frontend/src/pages/player/SetPin/index.tsx`, route `R.SetPin = "/set-pin"` in `paths.ts` + `routes.tsx` (two modes: pending temp → `pinSet`; signed-in legacy → `setMyPin` without current)
- Modify: `MapScreen` and `Mode` pages: when `me.has_pin === false` navigate to `R.SetPin` (replace)
- Modify: `Profile/index.tsx` ("เปลี่ยน PIN" row opening a sheet with current + new + confirm using `setMyPin`)
- Tests: `Login/pinLogin.test.tsx`, `Register/register.test.tsx` (update), `SetPin/setPin.test.tsx`, `Profile/changePin.test.tsx`, `MapScreen` gate test

- [ ] Step 1: Tests (mock `@/api/client`):
  - Login: submits `{phone, pin, intent:'login'}` to `/auth/pin/verify`; `PIN_INVALID` shows `login_err_pin_invalid` without changing the button box height; `set_pin` navigates to `/set-pin`.
  - Register: mismatched confirm shows `pin_err_mismatch` and makes no request; success posts `/auth/pin/register` then continues to profile step.
  - SetPin: weak PIN error shown; success navigates on.
  - Profile: change PIN posts `/me/pin` with `current_pin`.
  - Gate: `has_pin:false` on MapScreen redirects to `/set-pin`.
- [ ] Step 2 FAIL; Step 3 implement; Step 4 PASS + `npm run typecheck`; grep `-i otp` in `frontend/src/pages/player` returns nothing user-facing. Commit `Login: phone and PIN pages, set PIN and change PIN`.

### Task 6: Admin players page

**Files:**
- Create: `frontend/src/pages/admin/AdminPlayers/index.tsx` (uses `AdminShell`, `_shared/Dialog`, `_shared/Toast`, `_shared/ui`), route `/admin/players`, menu item "ผู้เล่น" in `AdminShell`
- Test: `AdminPlayers/adminPlayers.test.tsx`

- [ ] Step 1: Tests: four states (loading skeleton, not found text "ไม่พบเบอร์นี้", error text, found list); reset opens a dialog naming the phone and consequence; confirm shows the code once in large digits with expiry time; phone with no players shows "ล้าง PIN".
- [ ] Step 2 FAIL; Step 3 implement following existing admin look (no side stripes, no yellow); Step 4 PASS. Commit `Admin: players page to reset a forgotten PIN`.

### Task 7: Docs and verification

- Modify: `DECISIONS.md` (row "PIN แทน OTP" with all numbers, OTP row marked retired, `phone_verified_at` note), `docs/DESIGN.md` (`phone_pins` one row per phone, no growth, no plain codes), `DEPLOY.md` (migration 016 runs in deploy job; note old tabs get 410).
- [ ] Run frontend tests + typecheck + lint + build; backend suite on MySQL 8; check 360/390 px in th/en/zh with fixtures for Login, Register, SetPin, AdminPlayers (Edge for admin). Commit `Docs: PIN sign-in decisions, load and deploy notes`.
