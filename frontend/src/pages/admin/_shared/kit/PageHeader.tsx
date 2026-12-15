import type { ReactNode } from "react";
import { C, HEAD, T, W } from "../ui";

export interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  status?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ title, subtitle, status, actions }: PageHeaderProps) {
  return (
    <header style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 12 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
        <h1 style={{ margin: 0, fontFamily: HEAD, fontWeight: W.strong, fontSize: T.xl, lineHeight: 1.5, color: C.ink }}>{title}</h1>
        {subtitle ? <div style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>{subtitle}</div> : null}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        {status ? (
          <span aria-live="polite" style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>
            {status}
          </span>
        ) : null}
        {actions}
      </div>
    </header>
  );
}
