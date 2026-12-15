import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import type { Mode, OrderKind } from "@bcq/shared";
import { R } from "@/app/paths";
import { setFlow } from "@/app/flow";
import { currentLang, fmtDate, LANG_TAG } from "@/i18n";
import { isApiError } from "@/api/client";
import { createOrder, useMe } from "@/api/onboarding";
import { usePublicSettings } from "@/api/settings";
import { MainButton, PageHeader, StepBar, purchaseErrorKey } from "@/components/PurchaseUi";

const INK = "#1B3B2B";

const MODE_LABEL: Record<Mode, string> = {
  easy: "payment_mode_easy",
  medium: "payment_medium",
  hard: "payment_mode_hard",
};

export interface FreePayProps {
  kind: OrderKind;
  mode: Mode;
  seats: number;
  groupName?: string;
}

export default function FreePay({ kind, mode, seats, groupName }: FreePayProps) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const lang = currentLang();
  const me = useMe();
  const hours = usePublicSettings().data?.park_hours;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const sending = useRef(false);

  useEffect(() => {
    if (me.data === null) nav(R.Login, { replace: true });
  }, [me.data, nav]);

  const age = me.data?.age_group ?? "adult";
  const kindLabel =
    kind === "solo"
      ? t(age === "under15" ? "payment_kind_solo_child" : "payment_kind_solo")
      : kind === "team"
        ? t("payment_team_of_n", { count: seats })
        : t("payment_kind_school_n", { count: seats });
  const passDate = fmtDate(new Date(), { day: "numeric", month: "short", year: "numeric" }, lang);

  async function start() {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setMsg(null);
    try {
      const r = await createOrder({ kind, mode, seats, method: "free", group_name: groupName || undefined });
      setFlow({ orderId: r.order.id });
      nav(`${R.PaySuccess}?order=${r.order.id}`, { replace: true });
    } catch (e) {
      sending.current = false;
      setBusy(false);
      if (isApiError(e, "NO_SESSION")) return nav(R.Login, { replace: true });
      if (isApiError(e, "RUN_ALREADY_ACTIVE")) return nav(R.MapScreen, { replace: true });
      if (isApiError(e, "METHOD_NOT_ALLOWED")) {
        void qc.invalidateQueries({ queryKey: ["settings", "public"] });
        return;
      }
      setMsg(purchaseErrorKey(e));
    }
  }

  return (
    <div
      lang={LANG_TAG[lang]}
      data-testid="free-pay"
      style={{
        width: "100%",
        maxWidth: 480,
        margin: "0 auto",
        minHeight: "100dvh",
        boxSizing: "border-box",
        background: "#F7F2E6",
        fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
        color: INK,
        display: "flex",
        flexDirection: "column",
        padding: "20px 20px 26px",
        gap: 14,
        position: "relative",
        overflow: "hidden",
      }}
    >
      <PageHeader back={R.Register} backLabel={t("common_back_2")} title={t("payment_free_title")} />
      <StepBar step={3} label={t("payment_step_3_of_3")} />

      <p
        style={{
          margin: "8px 0 0",
          textAlign: "center",
          fontWeight: 900,
          fontSize: 40,
          lineHeight: 1.6,
          color: "#FFFDF8",
          textShadow: `0 3px 0 ${INK}, 3px 0 0 ${INK}, -3px 0 0 ${INK}, 0 -3px 0 ${INK}, 2px 2px 0 ${INK}, -2px -2px 0 ${INK}, 2px -2px 0 ${INK}, -2px 2px 0 ${INK}, 0 7px 0 #0E2419`,
        }}
      >
        {t("mode_free")}
      </p>

      <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: 8 }}>
        <span style={{ background: INK, color: "#F7F2E6", borderRadius: 999, padding: "4px 14px", fontWeight: 800, fontSize: 16, lineHeight: 1.6 }}>{t(MODE_LABEL[mode])}</span>
        <span style={{ background: "#BFE3B4", border: `2px solid ${INK}`, borderRadius: 999, padding: "2px 12px", fontWeight: 800, fontSize: 16, lineHeight: 1.6 }}>{kindLabel}</span>
      </div>

      <p data-testid="day-pass" style={{ margin: 0, textAlign: "center", fontWeight: 900, fontSize: 22, lineHeight: 1.6, fontVariantNumeric: "tabular-nums" }}>
        {t("payment_day_pass_d", { date: passDate })}
      </p>
      <p style={{ margin: 0, textAlign: "center", fontWeight: 700, fontSize: 17, lineHeight: 1.6, color: "#3F5747" }}>{t("mode_day_pass_note_free")}</p>
      <p style={{ margin: 0, textAlign: "center", fontWeight: 700, fontSize: 16, lineHeight: 1.6, color: "#55685C" }}>{t("payment_free_note")}</p>

      <MainButton onClick={start} busy={busy}>
        {t("payment_free_start")}
      </MainButton>
      <p
        role="status"
        style={{
          margin: 0,
          minHeight: 38,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          fontWeight: 800,
          fontSize: 16,
          lineHeight: 1.6,
          color: "#C8553D",
        }}
      >
        {msg ? t(msg, hours ? { open: hours.open, close: hours.close } : {}) : null}
      </p>
    </div>
  );
}
