import type { CSSProperties } from "react";

export const forest = "#0A472E";
export const leaf = "#1FA463";
export const buttonGreen = "#13804A";
export const lime = "#7BCB64";
export const gold = "#FBD24A";
export const goldDeep = "#B8891A";
export const cream = "#FFF9E6";
export const purple = "#C77CFF";
export const mutedOnCream = "#3D5A48";
export const lineOnCream = "#EADFB8";
export const saleRed = "#B42318";
export const errorTone = "#E8A08F";
export const qrWhite = "#FFFFFF";
export const silver = "#D4D8DC";
export const bronze = "#D9A777";

export const goldRimGradient = "linear-gradient(160deg, #FFE68A, #D9A520 45%, #FFE68A 70%, #B8891A)";
export const goldGlow = "0 0 24px rgba(251,210,74,0.45)";

export function goldRim(radius: number): CSSProperties {
  return {
    padding: 4,
    borderRadius: radius,
    background: goldRimGradient,
    boxShadow: goldGlow,
    boxSizing: "border-box",
  };
}

export function goldRimInner(radius: number): CSSProperties {
  return { borderRadius: Math.max(radius - 4, 0), overflow: "hidden" };
}

export const goldPill: CSSProperties = {
  background: cream,
  border: `3px solid ${gold}`,
  boxShadow: `0 3px 0 ${goldDeep}`,
  boxSizing: "border-box",
};

export const primaryButton: CSSProperties = {
  height: 60,
  borderRadius: 20,
  background: buttonGreen,
  color: cream,
  border: `3px solid ${gold}`,
  boxShadow: `0 5px 0 ${forest}`,
  fontWeight: 800,
  boxSizing: "border-box",
};

export const goldButton: CSSProperties = {
  height: 60,
  borderRadius: 20,
  background: gold,
  color: forest,
  border: `3px solid ${cream}`,
  boxShadow: `0 5px 0 ${goldDeep}`,
  fontWeight: 800,
  boxSizing: "border-box",
};

export const forestGround: CSSProperties = {
  background: `radial-gradient(120% 60% at 50% 0%, ${leaf} 0%, ${forest} 70%)`,
};

export const forestGroundLitBelow: CSSProperties = {
  background: `radial-gradient(120% 60% at 50% 100%, ${leaf} 0%, ${forest} 70%)`,
};

export const habitatWater = "#1F6F9E";
export const habitatDry = "#B4452F";
export const habitatNone = "#5F6F65";
export const tierSeedling = "#C9B07E";
export const tierRare = "#5FA8D3";
export const tierHeritage = "#8B5FBF";

export function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function creamA(alpha: number): string {
  return withAlpha(cream, alpha);
}

export function goldA(alpha: number): string {
  return withAlpha(gold, alpha);
}

export function forestA(alpha: number): string {
  return withAlpha(forest, alpha);
}

export const secondaryButton: CSSProperties = {
  height: 60,
  borderRadius: 20,
  background: cream,
  color: forest,
  border: `3px solid ${buttonGreen}`,
  fontWeight: 800,
  boxSizing: "border-box",
};

export const dangerButton: CSSProperties = {
  height: 60,
  borderRadius: 20,
  background: saleRed,
  color: cream,
  border: `3px solid ${saleRed}`,
  boxShadow: `0 5px 0 ${forest}`,
  fontWeight: 800,
  boxSizing: "border-box",
};

export const inputField: CSSProperties = {
  minHeight: 52,
  borderRadius: 14,
  background: cream,
  color: forest,
  border: `2px solid ${goldDeep}`,
  padding: "0 14px",
  fontSize: 16,
  fontFamily: "inherit",
  fontWeight: 500,
  boxSizing: "border-box",
};

export const inputFocusOutline: CSSProperties = { outline: `3px solid ${buttonGreen}`, outlineOffset: 0 };

export const inputFocusOutlineOnForest: CSSProperties = { outline: `3px solid ${gold}`, outlineOffset: 0 };

export const listRow: CSSProperties = {
  background: cream,
  color: forest,
  border: `3px solid ${gold}`,
  boxShadow: `0 3px 0 ${goldDeep}`,
  borderRadius: 20,
  boxSizing: "border-box",
};

export function iconTile(color: string): CSSProperties {
  return {
    width: 40,
    height: 40,
    flexShrink: 0,
    borderRadius: 12,
    background: color,
    color: color === leaf ? cream : forest,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  };
}
