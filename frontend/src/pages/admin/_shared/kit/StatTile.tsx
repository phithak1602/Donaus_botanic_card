import type { ReactNode } from "react";
import { C, HEAD, T, W } from "../ui";
import { cardStyle } from "./Card";

export interface StatTileProps {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  loading?: boolean;
}

export function StatTile({ label, value, sub, loading = false }: StatTileProps) {
  return (
    <div style={{ ...cardStyle, padding: "16px 18px", display: "flex", flexDirection: "column", gap: 2 }}>
      <div style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>{label}</div>
      <div
        className={loading ? "bcq-skeleton" : undefined}
        style={{
          fontFamily: HEAD,
          fontWeight: W.strong,
          fontSize: T.num,
          lineHeight: 1.6,
          fontVariantNumeric: "tabular-nums",
          color: loading ? "transparent" : C.ink,
          background: loading ? C.rowLine : undefined,
          borderRadius: loading ? 8 : undefined,
        }}
      >
        {loading ? "0" : value}
      </div>
      <div style={{ fontSize: T.xs, color: C.muted, lineHeight: 1.6, minHeight: 21 }}>{loading ? "" : sub}</div>
    </div>
  );
}
