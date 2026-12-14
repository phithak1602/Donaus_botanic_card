import type { QueryClient } from "@tanstack/react-query";
import type { Me } from "@bcq/shared";

const isMeKey = (key: readonly unknown[]) => key.length === 1 && key[0] === "me";

export function becomePlayer(qc: QueryClient, player: Me | null) {
  qc.removeQueries({ predicate: (q) => !isMeKey(q.queryKey) });
  qc.setQueryData(["me"], player);
}
