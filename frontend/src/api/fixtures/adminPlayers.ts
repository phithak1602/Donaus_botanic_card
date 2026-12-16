import type { AdminPinResetResponse, AdminPlayerLookup } from "@bcq/shared";
import { ApiError } from "../client";
import type { FixtureRoute } from "./index";

const digits = (raw: string | null): string => (raw ?? "").replace(/\D/g, "");

export const routes: FixtureRoute[] = [
  [
    "GET",
    "/admin/phone-pins",
    (_params, _body, query): AdminPlayerLookup => {
      const phone = digits(query.get("phone"));
      if (phone.length !== 10) throw new ApiError("PHONE_INVALID", 400);
      if (phone.endsWith("0000")) throw new ApiError("NOT_FOUND", 404);
      const masked = `${phone.slice(0, 2)}x-xxx-${phone.slice(-4)}`;
      if (phone.endsWith("9999")) return { phone_masked: masked, pin: "set", locked_until: null, players: [] };
      return {
        phone_masked: masked,
        pin: "set",
        locked_until: null,
        players: [
          { nickname: "แม่มะลิ", age_group: "adult", created_at: "2026-11-02T03:00:00.000Z", cards: 12 },
          { nickname: "น้องข้าวหอม", age_group: "under15", created_at: "2026-11-02T03:05:00.000Z", cards: 9 },
        ],
      };
    },
  ],
  [
    "POST",
    "/admin/phone-pins/reset",
    (_params, body): AdminPinResetResponse => {
      const phone = digits((body as { phone?: string } | undefined)?.phone ?? "");
      if (phone.endsWith("9999")) return { temp_code: null, expires_at: null, cleared: true };
      return { temp_code: "730591", expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(), cleared: false };
    },
  ],
];
