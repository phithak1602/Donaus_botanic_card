import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import type { Me } from "@bcq/shared";
import { setMyPin } from "@/api/onboarding";
import PinInput from "@/components/PinInput";
import { Sheet } from "@/components/Sheet";
import { buttonGreen, forest, mutedOnCream, primaryButton, saleRed } from "@/theme/themeA";
import { errorKey } from "../Login/signin";

const FONT = "Prompt, 'Noto Sans SC', sans-serif";

interface ChangePinProps {
  hasPin: boolean;
  onClose: () => void;
}

type Note = { ok: boolean; key: string } | null;

export default function ChangePin({ hasPin, onClose }: ChangePinProps) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [current, setCurrent] = useState("");
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [note, setNote] = useState<Note>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (busy) return;
    if ((hasPin && !/^\d{6}$/.test(current)) || !/^\d{6}$/.test(pin)) return setNote({ ok: false, key: "pin_err_length" });
    if (confirm !== pin) return setNote({ ok: false, key: "pin_err_mismatch" });
    setBusy(true);
    setNote(null);
    try {
      await setMyPin(hasPin ? { current_pin: current, pin } : { pin });
      const me = qc.getQueryData<Me | null>(["me"]);
      if (me) qc.setQueryData<Me>(["me"], { ...me, has_pin: true });
      setCurrent("");
      setPin("");
      setConfirm("");
      setNote({ ok: true, key: "profile_pin_saved" });
    } catch (e) {
      setNote({ ok: false, key: errorKey(e) });
    } finally {
      setBusy(false);
    }
  }

  const edit = (set: (v: string) => void) => (v: string) => {
    set(v);
    setNote(null);
  };

  return (
    <Sheet title={t("profile_change_pin")} testId="me-change-pin" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        style={{ display: "flex", flexDirection: "column", gap: 12, fontFamily: FONT, color: forest }}
      >
        {hasPin && <PinInput id="me-pin-current" label={t("profile_current_pin")} value={current} onChange={edit(setCurrent)} autoComplete="current-password" labelColor={forest} />}
        <PinInput id="me-pin-new" label={t("pin_new_label")} value={pin} onChange={edit(setPin)} autoComplete="new-password" labelColor={forest} describedBy="me-pin-hint" />
        <PinInput id="me-pin-confirm" label={t("pin_confirm_label")} value={confirm} onChange={edit(setConfirm)} autoComplete="new-password" labelColor={forest} />
        <p id="me-pin-hint" style={{ margin: 0, fontWeight: 700, fontSize: 16, lineHeight: 1.6, color: mutedOnCream }}>
          {t("pin_hint")} {t("pin_family_hint")}
        </p>
        <p role={note?.ok ? "status" : "alert"} style={{ margin: 0, minHeight: 52, fontWeight: 800, fontSize: 16, lineHeight: 1.6, color: note?.ok ? buttonGreen : saleRed }}>
          {note ? t(note.key) : ""}
        </p>
        <button
          type="submit"
          disabled={busy}
          aria-busy={busy || undefined}
          style={{ ...primaryButton, height: 60, borderRadius: 18, fontFamily: FONT, fontWeight: 900, fontSize: 20, opacity: busy ? 0.75 : 1 }}
        >
          {t("setpin_save")}
        </button>
      </form>
    </Sheet>
  );
}
