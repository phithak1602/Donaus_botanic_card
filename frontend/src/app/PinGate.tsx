import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { useMe } from "@/api/onboarding";
import { R } from "./paths";

interface PinGateProps {
  children: ReactNode;
}

export default function PinGate({ children }: PinGateProps) {
  const me = useMe();
  if (me.data && me.data.has_pin === false) return <Navigate to={R.SetPin} replace />;
  return <>{children}</>;
}
