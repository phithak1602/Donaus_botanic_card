import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { closePool, exec, getPool, one } from "../src/db";
import { ipLock } from "../src/modules/auth/pin";
import { now } from "../src/lib/time";
import { insertUser, newPhone, pinVerify, resetClock, resetPlayerData, setBangkokTime, setPhonePin, signUp, TEST_PIN } from "./helpers";

const app = createApp();

beforeAll(resetPlayerData);
beforeEach(() => {
  setBangkokTime("10:00");
  ipLock.clear();
});
afterEach(resetClock);
afterAll(() => closePool());

const pinRow = (phone: string) =>
  one<{ pin_hash: string | null; failed_attempts: number; locked_until: Date | null; temp_code_hash: string | null }>(
    getPool(),
    "SELECT pin_hash, failed_attempts, locked_until, temp_code_hash FROM phone_pins WHERE phone = ?",
    [phone],
  );

const cookieNames = (r: { headers: Record<string, unknown> }) =>
  ((r.headers["set-cookie"] as string[] | undefined) ?? []).map((c) => c.split("=")[0]);

describe("POST /auth/pin/register", () => {
  it("new phone: stores only a hash, answers new with the pending cookie, then POST /users works", async () => {
    const agent = request.agent(app);
    const phone = newPhone();
    const r = await agent.post("/api/auth/pin/register").send({ phone, pin: TEST_PIN }).expect(200);
    expect(r.body).toEqual({ kind: "new", existing: 0 });
    expect(cookieNames(r)).toContain("bcq_pending");
    const row = await pinRow(phone);
    expect(row?.pin_hash).toBeTruthy();
    expect(row?.pin_hash).not.toContain(TEST_PIN);
    await agent.post("/api/users").send({ nickname: "ใบเตย", age_group: "adult", guardian_consent: true, consent: true }).expect(201);
  });

  it("a weak PIN is refused with PIN_WEAK", async () => {
    const r = await request(app).post("/api/auth/pin/register").send({ phone: newPhone(), pin: "123456" }).expect(400);
    expect(r.body.error.code).toBe("PIN_WEAK");
  });

  it("a PIN that is not 6 digits is refused", async () => {
    const r = await request(app).post("/api/auth/pin/register").send({ phone: newPhone(), pin: "48291" }).expect(400);
    expect(r.body.error.code).toBe("VALIDATION");
  });

  it("phone with players and a PIN, wrong PIN → 409 PHONE_TAKEN and the try counts", async () => {
    const { phone } = await signUp(app);
    const r = await request(app).post("/api/auth/pin/register").send({ phone, pin: "905172" }).expect(409);
    expect(r.body.error.code).toBe("PHONE_TAKEN");
    expect((await pinRow(phone))?.failed_attempts).toBe(1);
  });

  it("phone with players and a PIN, the family PIN → choose with can_add (add a player)", async () => {
    const { phone } = await signUp(app);
    const agent = request.agent(app);
    const r = await agent.post("/api/auth/pin/register").send({ phone, pin: TEST_PIN }).expect(200);
    expect(r.body.kind).toBe("choose");
    expect(r.body.can_add).toBe(true);
    await agent.post("/api/users").send({ nickname: "น้องฝน", age_group: "under15", guardian_consent: true, consent: true }).expect(201);
  });

  it("phone with players but no PIN (old OTP account) → 409 PHONE_TAKEN, no PIN is set", async () => {
    const phone = newPhone();
    await insertUser(phone, "ผู้เล่นเก่า");
    const r = await request(app).post("/api/auth/pin/register").send({ phone, pin: TEST_PIN }).expect(409);
    expect(r.body.error.code).toBe("PHONE_TAKEN");
    expect(await pinRow(phone)).toBeNull();
  });

  it("PIN set but sign-up not finished: the same PIN → new again, another PIN → PIN_INVALID", async () => {
    const phone = newPhone();
    await request(app).post("/api/auth/pin/register").send({ phone, pin: TEST_PIN }).expect(200);
    const again = await request(app).post("/api/auth/pin/register").send({ phone, pin: TEST_PIN }).expect(200);
    expect(again.body.kind).toBe("new");
    const other = await request(app).post("/api/auth/pin/register").send({ phone, pin: "905172" }).expect(400);
    expect(other.body.error.code).toBe("PIN_INVALID");
  });

  it("the phone is normalised: register 081-xxx, sign in with 08x digits only", async () => {
    const digits = newPhone();
    const dashed = `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
    const agent = request.agent(app);
    await agent.post("/api/auth/pin/register").send({ phone: dashed, pin: TEST_PIN }).expect(200);
    await agent.post("/api/users").send({ nickname: "ต้นข้าว", age_group: "adult", guardian_consent: true, consent: true }).expect(201);
    const r = await pinVerify(request.agent(app), digits, TEST_PIN);
    expect(r.status).toBe(200);
    expect(r.body.kind).toBe("session");
  });
});

describe("POST /auth/pin/verify", () => {
  it("one player → session; phone_verified_at is no longer written", async () => {
    const { phone, me } = await signUp(app);
    const r = await pinVerify(request.agent(app), phone, TEST_PIN);
    expect(r.status).toBe(200);
    expect(r.body.kind).toBe("session");
    expect(r.body.player.id).toBe(me.id);
    expect(r.body.player.has_pin).toBe(true);
    const u = await one<{ v: Date | null }>(getPool(), "SELECT phone_verified_at AS v FROM users WHERE id = ?", [me.id]);
    expect(u?.v).toBeNull();
  });

  it("two players on the phone, a second device with the same PIN → choose", async () => {
    const { phone } = await signUp(app);
    await insertUser(phone, "น้องฟ้า", "under15");
    const r = await pinVerify(request.agent(app), phone, TEST_PIN);
    expect(r.body.kind).toBe("choose");
    expect(r.body.players).toHaveLength(2);
  });

  it("register intent on a one-player phone → choose with can_add", async () => {
    const { phone } = await signUp(app);
    const r = await pinVerify(request.agent(app), phone, TEST_PIN, "register");
    expect(r.body.kind).toBe("choose");
    expect(r.body.can_add).toBe(true);
  });

  it("wrong PIN → PIN_INVALID; unknown phone → PIN_INVALID", async () => {
    const { phone } = await signUp(app);
    const wrong = await pinVerify(request.agent(app), phone, "905172");
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe("PIN_INVALID");
    const unknown = await pinVerify(request.agent(app), newPhone(), TEST_PIN);
    expect(unknown.body.error.code).toBe("PIN_INVALID");
  });

  it("old account without a PIN → PIN_NOT_SET", async () => {
    const phone = newPhone();
    await insertUser(phone, "ผู้เล่นเก่า");
    const r = await pinVerify(request.agent(app), phone, TEST_PIN);
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("PIN_NOT_SET");
  });

  it("5 wrong tries from one address lock that phone and address, even for the right PIN", async () => {
    const { phone } = await signUp(app);
    for (let i = 0; i < 5; i++) await pinVerify(request.agent(app), phone, "905172");
    const r = await pinVerify(request.agent(app), phone, TEST_PIN);
    expect(r.status).toBe(423);
    expect(r.body.error.code).toBe("PIN_LOCKED");
    expect(new Date(r.body.error.details.locked_until).getTime()).toBeGreaterThan(now().getTime());
  });

  it("20 wrong tries within an hour from any address lock the phone for an hour", async () => {
    const { phone } = await signUp(app);
    await exec(getPool(), "UPDATE phone_pins SET failed_attempts = 19, first_failed_at = ? WHERE phone = ?", [now(), phone]);
    const r = await pinVerify(request.agent(app), phone, "905172");
    expect(r.status).toBe(423);
    ipLock.clear();
    const right = await pinVerify(request.agent(app), phone, TEST_PIN);
    expect(right.status).toBe(423);
    expect(right.body.error.code).toBe("PIN_LOCKED");
    const until = new Date(right.body.error.details.locked_until).getTime();
    expect(until - now().getTime()).toBeGreaterThan(59 * 60_000);
  });

  it("the right PIN resets the failure count", async () => {
    const { phone } = await signUp(app);
    await pinVerify(request.agent(app), phone, "905172");
    await pinVerify(request.agent(app), phone, "905172");
    expect((await pinRow(phone))?.failed_attempts).toBe(2);
    await pinVerify(request.agent(app), phone, TEST_PIN);
    expect((await pinRow(phone))?.failed_attempts).toBe(0);
  });
});

describe("temporary code from staff → POST /auth/pin/set", () => {
  async function withTempCode() {
    const { phone, me } = await signUp(app);
    const { issueTempCode } = await import("../src/modules/auth/pin");
    const { code } = await issueTempCode(getPool(), phone, now());
    return { phone, me, code };
  }

  it("the temp code answers set_pin; a weak new PIN is refused; a good one signs in", async () => {
    const { phone, me, code } = await withTempCode();
    const agent = request.agent(app);
    const v = await pinVerify(agent, phone, code);
    expect(v.status).toBe(200);
    expect(v.body).toEqual({ kind: "set_pin" });
    const weak = await agent.post("/api/auth/pin/set").send({ pin: "111111" }).expect(400);
    expect(weak.body.error.code).toBe("PIN_WEAK");
    const ok = await agent.post("/api/auth/pin/set").send({ pin: "730591" }).expect(200);
    expect(ok.body.kind).toBe("session");
    expect(ok.body.player.id).toBe(me.id);
    const again = await pinVerify(request.agent(app), phone, "730591");
    expect(again.body.kind).toBe("session");
  });

  it("after the new PIN is set the temp code and the old pending cookie no longer work", async () => {
    const { phone, code } = await withTempCode();
    const agent = request.agent(app);
    await pinVerify(agent, phone, code);
    await agent.post("/api/auth/pin/set").send({ pin: "730591" }).expect(200);
    const reuse = await pinVerify(request.agent(app), phone, code);
    expect(reuse.body.error.code).toBe("PIN_INVALID");
    const second = await agent.post("/api/auth/pin/set").send({ pin: "830592" });
    expect(second.status).toBe(401);
    expect(second.body.error.code).toBe("NO_PENDING");
  });

  it("an expired temp code → PIN_NOT_SET", async () => {
    const { phone, code } = await withTempCode();
    setBangkokTime("10:16");
    const r = await pinVerify(request.agent(app), phone, code);
    expect(r.body.error.code).toBe("PIN_NOT_SET");
  });

  it("the old PIN stops working after a reset", async () => {
    const { phone } = await withTempCode();
    const r = await pinVerify(request.agent(app), phone, TEST_PIN);
    expect(r.body.error.code).toBe("PIN_INVALID");
  });

  it("POST /auth/pin/set needs the pending cookie of a temp code", async () => {
    const r = await request(app).post("/api/auth/pin/set").send({ pin: "730591" }).expect(401);
    expect(r.body.error.code).toBe("NO_PENDING");
    const agent = request.agent(app);
    await agent.post("/api/auth/pin/register").send({ phone: newPhone(), pin: TEST_PIN }).expect(200);
    const plain = await agent.post("/api/auth/pin/set").send({ pin: "730591" }).expect(401);
    expect(plain.body.error.code).toBe("NO_PENDING");
  });

  it("the pending cookie of a temp code cannot pick a player before a PIN is set", async () => {
    const { phone, me, code } = await withTempCode();
    const agent = request.agent(app);
    await pinVerify(agent, phone, code);
    const r = await agent.post("/api/auth/select-player").send({ player_id: me.id }).expect(401);
    expect(r.body.error.code).toBe("NO_PENDING");
  });
});

describe("old OTP endpoints after the update", () => {
  it("/auth/otp and /auth/verify answer 410 APP_UPDATED", async () => {
    const a = await request(app).post("/api/auth/otp").send({ phone: newPhone() }).expect(410);
    expect(a.body.error.code).toBe("APP_UPDATED");
    const b = await request(app).post("/api/auth/verify").send({ phone: newPhone(), code: "123456", intent: "login" }).expect(410);
    expect(b.body.error.code).toBe("APP_UPDATED");
  });
});

describe("setPhonePin helper", () => {
  it("gives an existing phone a PIN directly (test setup)", async () => {
    const phone = newPhone();
    await insertUser(phone, "ผู้เล่นเก่า");
    await setPhonePin(phone);
    const r = await pinVerify(request.agent(app), phone, TEST_PIN);
    expect(r.body.kind).toBe("session");
  });
});
