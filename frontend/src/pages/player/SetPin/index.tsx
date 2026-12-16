import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import type { Me } from "@bcq/shared";
import { IMG } from "@/assets/manifest";
import { GameImage } from "@/components/GameImage";
import PinInput from "@/components/PinInput";
import { R } from "@/app/paths";
import { setFlow } from "@/app/flow";
import { LANG_TAG, currentLang } from "@/i18n";
import { pinSet, setMyPin, useMe } from "@/api/onboarding";
import { becomePlayer } from "@/api/session";
import { errorKey, goAfterSignIn, PICK_KEY } from "../Login/signin";
import { cream, creamA, errorTone, forest, forestGround, primaryButton } from "@/theme/themeA";

const FONT = "Prompt, 'Noto Sans SC', sans-serif";

export default function SetPin() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const routeState = useLocation().state as { via?: string; phone?: string } | null;
  const fromTemp = routeState?.via === "temp";
  const phone = routeState?.phone ?? "";
  const me = useMe();
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<{ key: string; field: "pin" | "confirm" | null } | null>(null);
  const [busy, setBusy] = useState(false);

  if (!fromTemp && me.isSuccess && !me.data) return <Navigate to={R.Login} replace />;

  async function save() {
    if (busy) return;
    if (!/^\d{6}$/.test(pin)) return setError({ key: "pin_err_length", field: "pin" });
    if (confirm !== pin) return setError({ key: "pin_err_mismatch", field: "confirm" });
    setBusy(true);
    setError(null);
    try {
      if (fromTemp) {
        const r = await pinSet({ pin });
        if (r.kind === "session") {
          becomePlayer(qc, r.player);
          await goAfterSignIn(qc, nav);
        } else if (r.kind === "choose") {
          sessionStorage.setItem(PICK_KEY, JSON.stringify({ phone, players: r.players, can_add: r.can_add }));
          nav(R.LoginPick, { replace: true });
        } else {
          setFlow({ phoneVerified: phone || undefined });
          nav(R.Mode, { replace: true });
        }
      } else {
        await setMyPin({ pin });
        const current = qc.getQueryData<Me | null>(["me"]);
        if (current) qc.setQueryData<Me>(["me"], { ...current, has_pin: true });
        await goAfterSignIn(qc, nav);
      }
    } catch (e) {
      setError({ key: errorKey(e), field: null });
      setPin("");
      setConfirm("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      lang={LANG_TAG[currentLang()]}
      style={{
        width: "100%",
        maxWidth: 480,
        margin: "0 auto",
        minHeight: "100dvh",
        boxSizing: "border-box",
        ...forestGround,
        fontFamily: FONT,
        color: cream,
        display: "flex",
        flexDirection: "column",
        padding: "24px 18px 26px",
        gap: 14,
      }}
    >
      <GameImage src={IMG.mascot_pruk} alt="" style={{ alignSelf: "center", height: 120, objectFit: "contain" }} />
      <h1 style={{ margin: 0, fontWeight: 900, fontSize: 32, lineHeight: 1.3, textAlign: "center", color: cream }}>{t("setpin_title")}</h1>
      <p style={{ margin: 0, fontWeight: 700, fontSize: 17, lineHeight: 1.6, textAlign: "center", color: creamA(0.9) }}>
        {fromTemp ? t("setpin_sub") : t("setpin_legacy_sub")}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        style={{ display: "flex", flexDirection: "column", gap: 14, flex: 1 }}
      >
        <PinInput
          id="setpin-new"
          label={t("pin_new_label")}
          value={pin}
          onChange={(v) => {
            setPin(v);
            setError(null);
          }}
          autoComplete="new-password"
          invalid={error?.field === "pin"}
          describedBy="setpin-hint"
        />
        <PinInput
          id="setpin-confirm"
          label={t("pin_confirm_label")}
          value={confirm}
          onChange={(v) => {
            setConfirm(v);
            setError(null);
          }}
          autoComplete="new-password"
          invalid={error?.field === "confirm"}
          describedBy="setpin-hint"
        />
        <p id="setpin-hint" style={{ margin: 0, fontWeight: 700, fontSize: 16, lineHeight: 1.6, color: creamA(0.85) }}>
          {t("pin_hint")} {t("pin_family_hint")}
        </p>
        <p role="alert" style={{ margin: 0, minHeight: 52, fontWeight: 800, fontSize: 16, lineHeight: 1.6, textAlign: "center", color: errorTone }}>
          {error ? t(error.key) : ""}
        </p>
        <button
          type="submit"
          disabled={busy}
          aria-busy={busy || undefined}
          style={{
            ...primaryButton,
            marginTop: "auto",
            height: 70,
            borderRadius: 22,
            boxShadow: `0 7px 0 ${forest}`,
            fontFamily: FONT,
            fontWeight: 900,
            fontSize: 24,
            opacity: busy ? 0.75 : 1,
          }}
        >
          {t("setpin_save")}
        </button>
      </form>
    </div>
  );
}
