import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app";
import { closePool, getPool, one } from "../src/db";
import { ipLock } from "../src/modules/auth/pin";
import { insertUser, newPhone, pinVerify, resetClock, resetPlayerData, resetStaffData, setBangkokTime, setPhonePin, signUp, staffAgent, TEST_PIN } from "./helpers";

const app = createApp();

beforeAll(async () => {
  await resetPlayerData();
  await resetStaffData();
});
beforeEach(() => {
  setBangkokTime("10:00");
  ipLock.clear();
});
afterEach(resetClock);
afterAll(() => closePool());

async function legacyPlayer() {
  const phone = newPhone();
  const id = await insertUser(phone, "ผู้เล่นเก่า");
  await setPhonePin(phone);
  const agent = request.agent(app);
  await pinVerify(agent, phone);
  await getPool().query("DELETE FROM phone_pins WHERE phone = ?", [phone]);
  return { agent, phone, id };
}

const pinRowOf = (phone: string) => one<{ n: number }>(getPool(), "SELECT COUNT(*) AS n FROM phone_pins WHERE phone = ?", [phone]);

describe("POST /me/pin", () => {
  it("an old account without a PIN sets one without current_pin; GET /me then says has_pin", async () => {
    const { agent, phone } = await legacyPlayer();
    expect((await agent.get("/api/me").expect(200)).body.has_pin).toBe(false);
    await agent.post("/api/me/pin").send({ pin: "730591" }).expect(204);
    expect((await agent.get("/api/me").expect(200)).body.has_pin).toBe(true);
    const r = await pinVerify(request.agent(app), phone, "730591");
    expect(r.body.kind).toBe("session");
  });

  it("a phone that has a PIN needs the current PIN", async () => {
    const { agent } = await signUp(app);
    const r = await agent.post("/api/me/pin").send({ pin: "730591" }).expect(400);
    expect(r.body.error.code).toBe("PIN_INVALID");
  });

  it("a wrong current PIN counts toward the lock", async () => {
    const { agent, phone } = await signUp(app);
    const r = await agent.post("/api/me/pin").send({ current_pin: "905172", pin: "730591" }).expect(400);
    expect(r.body.error.code).toBe("PIN_INVALID");
    const row = await one<{ failed_attempts: number }>(getPool(), "SELECT failed_attempts FROM phone_pins WHERE phone = ?", [phone]);
    expect(row?.failed_attempts).toBe(1);
  });

  it("a weak new PIN is refused", async () => {
    const { agent } = await signUp(app);
    const r = await agent.post("/api/me/pin").send({ current_pin: TEST_PIN, pin: "654321" }).expect(400);
    expect(r.body.error.code).toBe("PIN_WEAK");
  });

  it("changing the PIN: the new one signs in, the old one no longer does", async () => {
    const { agent, phone } = await signUp(app);
    await agent.post("/api/me/pin").send({ current_pin: TEST_PIN, pin: "730591" }).expect(204);
    expect((await pinVerify(request.agent(app), phone, "730591")).body.kind).toBe("session");
    expect((await pinVerify(request.agent(app), phone, TEST_PIN)).body.error.code).toBe("PIN_INVALID");
  });

  it("needs a player session", async () => {
    await request(app).post("/api/me/pin").send({ pin: "730591" }).expect(401);
  });
});

describe("DELETE /me and the phone's PIN", () => {
  it("the last player of a phone takes the PIN row with them; the phone can sign up again with another PIN", async () => {
    const { agent, phone } = await signUp(app);
    await agent.delete("/api/me").expect(200);
    expect(Number((await pinRowOf(phone))?.n)).toBe(0);
    const r = await request(app).post("/api/auth/pin/register").send({ phone, pin: "730591" }).expect(200);
    expect(r.body.kind).toBe("new");
  });

  it("the PIN stays while another player still uses the phone", async () => {
    const phone = newPhone();
    await insertUser(phone, "พี่");
    await setPhonePin(phone);
    const { agent } = await signUp(app, { phone, nickname: "น้อง" });
    await agent.delete("/api/me").expect(200);
    expect(Number((await pinRowOf(phone))?.n)).toBe(1);
  });
});

describe("POST /me/pin after a staff reset", () => {
  async function resetPhone(phone: string, login: string) {
    const staff = await staffAgent(app, login, "staff");
    return (await staff.post("/api/admin/phone-pins/reset").send({ phone }).expect(200)).body.temp_code as string;
  }

  it("GET /me keeps has_pin true, so a signed-in player is not sent to set a PIN", async () => {
    const { agent, phone } = await signUp(app);
    await resetPhone(phone, "test_reset1");
    expect((await agent.get("/api/me").expect(200)).body.has_pin).toBe(true);
  });

  it("a session cannot set a new PIN without the temp code", async () => {
    const { agent, phone } = await signUp(app);
    const code = await resetPhone(phone, "test_reset2");
    const r = await agent.post("/api/me/pin").send({ pin: "730591" }).expect(400);
    expect(r.body.error.code).toBe("PIN_INVALID");
    expect((await pinVerify(request.agent(app), phone, code)).body).toEqual({ kind: "set_pin" });
  });

  it("the temp code as current_pin sets the new PIN", async () => {
    const { agent, phone } = await signUp(app);
    const code = await resetPhone(phone, "test_reset3");
    await agent.post("/api/me/pin").send({ current_pin: code, pin: "730591" }).expect(204);
    expect((await pinVerify(request.agent(app), phone, "730591")).body.kind).toBe("session");
  });
});
