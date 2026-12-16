import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { cream, forest, gold } from "@/theme/themeA";

const SHOW_MS = 8000;

interface OtherStationNoticeProps {
  scanned: number;
  chosen: number;
}

export default function OtherStationNotice({ scanned, chosen }: OtherStationNoticeProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);

  useEffect(() => {
    if (!open) return;
    const h = window.setTimeout(() => setOpen(false), SHOW_MS);
    return () => window.clearTimeout(h);
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="status"
      style={{
        position: "fixed",
        top: 78,
        left: 0,
        right: 0,
        margin: "0 auto",
        width: "calc(100% - 24px)",
        maxWidth: 456,
        boxSizing: "border-box",
        zIndex: 30,
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "10px 6px 10px 16px",
        borderRadius: 18,
        background: forest,
        border: `2px solid ${gold}`,
        color: cream,
        boxShadow: "0 8px 20px rgba(0, 0, 0, 0.3)",
        animation: "toast 1.2s ease-out both",
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 800, fontSize: 17, lineHeight: 1.6, color: gold }}>{t("station_other_scanned_h", { n: scanned })}</div>
        <div style={{ fontWeight: 500, fontSize: 16, lineHeight: 1.6 }}>{t("station_other_scanned_s", { n: scanned, chosen })}</div>
      </div>
      <button
        type="button"
        aria-label={t("common_close")}
        onClick={() => setOpen(false)}
        style={{ width: 48, height: 48, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 0, border: "none", borderRadius: "50%", background: "transparent", color: cream, cursor: "pointer" }}
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );
}
