import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { useTranslation } from "react-i18next";
import GuideTour, { markTourSeen, tourSeen, type TourStep, type TourTheme } from "@/components/GuideTour";
import { FIXTURE_MODE, VISUAL_MODE } from "@/app/env";
import { buttonGreen, cream, forest, forestA, gold, goldDeep, mutedOnCream } from "@/theme/themeA";

export const MAP_TOUR_KEY = "bcq.tour.map.v1";

const THEME: TourTheme = {
  font: "Prompt, 'Noto Sans SC', sans-serif",
  ink: forest,
  muted: mutedOnCream,
  surface: cream,
  accent: buttonGreen,
  accentText: cream,
  line: buttonGreen,
  scrim: forestA(0.62),
  ring: gold,
  radius: 20,
  border: `3px solid ${gold}`,
  shadow: `0 5px 0 ${goldDeep}`,
  buttonRadius: 14,
  buttonHeight: 48,
  titleSize: 20,
  bodySize: 16,
  weight: 700,
  titleWeight: 900,
  prefer: ["below", "above"],
};

const STEPS: [string, string][] = [
  ["map-progress", "progress"],
  ["map-gp", "gp"],
  ["map-rank", "rank"],
  ["map-area", "map"],
  ["map-heading", "heading"],
  ["tab-cards", "cards"],
  ["tab-duel", "duel"],
  ["tab-rewards", "rewards"],
  ["tab-me", "me"],
];

interface MapTourProps {
  ready: boolean;
}

export default function MapTour({ ready }: MapTourProps) {
  const { t } = useTranslation();
  const [qs, setQs] = useSearchParams();
  const asked = qs.get("tour") === "1";
  const [open, setOpen] = useState(false);
  const closed = useRef(false);

  useEffect(() => {
    if (!asked) closed.current = false;
  }, [asked]);

  useEffect(() => {
    if (!ready || open || closed.current) return;
    if (asked || (!FIXTURE_MODE && !VISUAL_MODE && !tourSeen(MAP_TOUR_KEY))) setOpen(true);
  }, [ready, asked, open]);

  const steps: TourStep[] = useMemo(() => STEPS.map(([target, k]) => ({ target, title: t(`tour_${k}_t`), body: t(`tour_${k}_b`) })), [t]);

  const close = useCallback(() => {
    closed.current = true;
    markTourSeen(MAP_TOUR_KEY);
    setOpen(false);
    if (asked) {
      const next = new URLSearchParams(qs);
      next.delete("tour");
      setQs(next, { replace: true });
    }
  }, [asked, qs, setQs]);

  return (
    <GuideTour
      steps={steps}
      open={open}
      onClose={close}
      theme={THEME}
      labels={{ next: t("tour_next"), back: t("tour_back"), skip: t("tour_skip"), done: t("tour_done"), stepOf: (n, total) => t("tour_step_n", { n, total }) }}
    />
  );
}
