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

export const forestGround: CSSProperties = {
  background: `radial-gradient(120% 60% at 50% 0%, ${leaf} 0%, ${forest} 70%)`,
};
