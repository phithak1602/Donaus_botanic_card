const TZ = "Asia/Bangkok";

export function bangkokHm(d: Date | string | number): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(d));
}

export function passEndLabel(validUntil: string | null | undefined): { key: "main_day_pass_midnight" } | { key: "main_day_pass_until_t"; time: string } {
  if (!validUntil || !Number.isFinite(Date.parse(validUntil))) return { key: "main_day_pass_midnight" };
  const hm = bangkokHm(validUntil);
  return hm === "00:00" ? { key: "main_day_pass_midnight" } : { key: "main_day_pass_until_t", time: hm };
}
