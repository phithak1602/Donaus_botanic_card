import type { ButtonHTMLAttributes, CSSProperties } from "react";
import { C, HEAD, RADIUS, T, W } from "../ui";

export type ButtonVariant = "primary" | "secondary" | "accent" | "danger" | "ghost";
export type ButtonSize = "md" | "sm";

const TONE: Record<ButtonVariant, CSSProperties> = {
  primary: { background: C.ink, color: C.cream, border: "1.5px solid transparent" },
  secondary: { background: "#FFFFFF", color: C.ink, border: `1.5px solid ${C.field}` },
  accent: { background: C.green, color: "#FFFFFF", border: "1.5px solid transparent" },
  danger: { background: C.danger, color: "#FFFFFF", border: "1.5px solid transparent" },
  ghost: { background: "transparent", color: C.green, border: "1.5px solid transparent" },
};

export function buttonStyle(variant: ButtonVariant = "secondary", size: ButtonSize = "md", disabled = false): CSSProperties {
  return {
    ...TONE[variant],
    height: size === "md" ? 42 : 34,
    padding: size === "md" ? "0 16px" : "0 12px",
    borderRadius: RADIUS.md,
    fontFamily: HEAD,
    fontWeight: W.strong,
    fontSize: size === "md" ? T.sm : T.xs,
    lineHeight: 1.6,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    boxSizing: "border-box",
    whiteSpace: "nowrap",
    textDecoration: "none",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1,
    transition: "background-color 150ms, opacity 150ms",
  };
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  busy?: boolean;
}

export function Button({ variant = "secondary", size = "md", busy = false, disabled, type = "button", style, children, ...rest }: ButtonProps) {
  const off = Boolean(disabled || busy);
  return (
    <button {...rest} type={type} disabled={off} aria-busy={busy || undefined} style={{ ...buttonStyle(variant, size, off), ...style }}>
      {children}
    </button>
  );
}
