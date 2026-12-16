import { useState } from "react";
import { useTranslation } from "react-i18next";
import { forest, goldDeep, inputField, inputFocusOutlineOnForest, saleRed } from "@/theme/themeA";

const FONT = "Prompt, 'Noto Sans SC', sans-serif";

export interface PinInputProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password" | "one-time-code";
  invalid?: boolean;
  describedBy?: string;
  onBlur?: () => void;
  labelColor?: string;
}

export default function PinInput({ id, label, value, onChange, autoComplete, invalid, describedBy, onBlur, labelColor }: PinInputProps) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  const [focus, setFocus] = useState(false);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <label htmlFor={id} style={{ fontWeight: 800, fontSize: 18, lineHeight: 1.6, color: labelColor }}>
        {label}
      </label>
      <span style={{ position: "relative", display: "flex" }}>
        <input
          id={id}
          type={shown ? "text" : "password"}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          autoComplete={autoComplete}
          value={value}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
          onFocus={() => setFocus(true)}
          onBlur={() => {
            setFocus(false);
            onBlur?.();
          }}
          style={{
            ...inputField,
            ...(focus ? inputFocusOutlineOnForest : null),
            height: 66,
            width: "100%",
            minWidth: 0,
            boxSizing: "border-box",
            padding: "0 112px 0 16px",
            borderRadius: 18,
            fontFamily: FONT,
            fontWeight: 900,
            fontSize: 28,
            letterSpacing: 8,
            border: `2px solid ${invalid ? saleRed : goldDeep}`,
          }}
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-controls={id}
          aria-pressed={shown}
          style={{
            position: "absolute",
            right: 6,
            top: 9,
            width: 100,
            height: 48,
            border: "none",
            borderRadius: 14,
            background: "transparent",
            color: forest,
            fontFamily: FONT,
            fontWeight: 800,
            fontSize: 16,
            textDecoration: "underline",
            textDecorationColor: goldDeep,
            cursor: "pointer",
          }}
        >
          {shown ? t("pin_hide") : t("pin_show")}
        </button>
      </span>
    </div>
  );
}
