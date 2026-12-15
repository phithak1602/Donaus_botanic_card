import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { R } from "@/app/paths";
import { LANG_TAG, currentLang } from "@/i18n";
import { cream, creamA, forest, forestGround, goldPill, goldRim, primaryButton } from "@/theme/themeA";
import howtoVideo from "@/assets/video/howto-th.mp4";
import howtoPoster from "@/assets/video/howto-th-poster.webp";

const ff = "Prompt, 'Noto Sans SC', sans-serif";

export default function HowTo() {
  const { t } = useTranslation();
  const lang = currentLang();
  return (
    <div lang={LANG_TAG[lang]} style={{ width: "100%", maxWidth: 480, margin: "0 auto", height: "100dvh", boxSizing: "border-box", ...forestGround, fontFamily: ff, color: cream, display: "flex", flexDirection: "column", alignItems: "center", padding: "20px 20px 26px", gap: 14 }}>
      <h1 style={{ margin: 0, flexShrink: 0, fontWeight: 800, fontSize: 28, lineHeight: 1.4, textAlign: "center" }}>{t("profile_how_to_play")}</h1>
      <p style={{ margin: 0, flexShrink: 0, ...goldPill, color: forest, borderRadius: 22, padding: "6px 16px", fontWeight: 700, fontSize: 16, lineHeight: 1.6, textAlign: "center" }}>{t("howto_sub")}</p>
      <div style={{ ...goldRim(28), width: "100%", maxHeight: "calc(62dvh + 8px)", minHeight: 120, flex: "0 1 auto", display: "flex", justifyContent: "center" }}>
        <video
          data-testid="howto-video"
          src={howtoVideo}
          poster={howtoPoster}
          controls
          playsInline
          preload="none"
          aria-label={t("howto_video_label")}
          style={{ display: "block", width: "100%", minHeight: 0, flex: "1 1 auto", aspectRatio: "9 / 16", objectFit: "contain", background: forest, borderRadius: 24, boxSizing: "border-box" }}
        />
      </div>
      {lang !== "th" ? <p style={{ margin: 0, flexShrink: 0, fontWeight: 600, fontSize: 16, lineHeight: 1.6, color: creamA(0.95), textAlign: "center" }}>{t("howto_captions_thai")}</p> : null}
      <Link
        to={R.Main}
        data-testid="howto-start"
        style={{ ...primaryButton, position: "relative", overflow: "hidden", marginTop: "auto", flexShrink: 0, width: "100%", height: 64, borderRadius: 22, boxShadow: `0 6px 0 ${forest}`, fontSize: 22, textShadow: `0 2px 0 ${forest}`, display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none" }}
      >
        <span aria-hidden="true" style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: "40%", background: `linear-gradient(105deg, transparent, ${creamA(0.5)}, transparent)`, animation: "shine 2.6s ease-in-out infinite" }} />
        {t("howto_start")}
      </Link>
    </div>
  );
}
