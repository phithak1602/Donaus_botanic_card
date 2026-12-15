import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { R } from "@/app/paths";
import { LANG_TAG, currentLang } from "@/i18n";
import howtoVideo from "@/assets/video/howto-th.mp4";
import howtoPoster from "@/assets/video/howto-th-poster.webp";

const ff = "Prompt, 'Noto Sans SC', sans-serif";

export default function HowTo() {
  const { t } = useTranslation();
  const lang = currentLang();
  return (
    <div lang={LANG_TAG[lang]} style={{ width: "100%", maxWidth: 480, margin: "0 auto", minHeight: "100dvh", boxSizing: "border-box", background: "#F7F2E6", fontFamily: ff, color: "#1B3B2B", display: "flex", flexDirection: "column", alignItems: "center", padding: "20px 20px 26px", gap: 14 }}>
      <h1 style={{ margin: 0, fontWeight: 900, fontSize: 28, lineHeight: 1.4 }}>{t("profile_how_to_play")}</h1>
      <p style={{ margin: 0, fontWeight: 600, fontSize: 17, lineHeight: 1.6, textAlign: "center" }}>{t("howto_sub")}</p>
      <video
        data-testid="howto-video"
        src={howtoVideo}
        poster={howtoPoster}
        controls
        playsInline
        preload="none"
        aria-label={t("howto_video_label")}
        style={{ width: "100%", maxHeight: "62dvh", aspectRatio: "9 / 16", objectFit: "contain", background: "#0E2419", border: "3px solid #1B3B2B", borderRadius: 24, boxShadow: "0 6px 0 #1B3B2B", boxSizing: "border-box" }}
      />
      {lang !== "th" ? <p style={{ margin: 0, fontWeight: 600, fontSize: 16, lineHeight: 1.6, color: "#55685C", textAlign: "center" }}>{t("howto_captions_thai")}</p> : null}
      <Link
        to={R.Main}
        data-testid="howto-start"
        style={{ marginTop: "auto", width: "100%", height: 64, boxSizing: "border-box", borderRadius: 22, border: "3px solid #1B3B2B", background: "#2F7D4A", color: "#FFFFFF", fontWeight: 900, fontSize: 22, boxShadow: "0 6px 0 #1B3B2B", display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none" }}
      >
        {t("howto_start")}
      </Link>
    </div>
  );
}
