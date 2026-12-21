import type { AdminStationRow } from '@bcq/shared';

export function stationProblem(r: AdminStationRow): string {
  const out: string[] = [];
  if (r.camera_pct != null) out.push(`กล้องมีปัญหา ${r.camera_pct}%`);
  const note = r.closed_reason?.trim();
  if (note) out.push(note);
  if (r.lat == null || r.lng == null) out.push('ยังไม่มีพิกัด');
  return out.join(', ');
}

export function problemsFirst(rows: AdminStationRow[]): number[] {
  const byId = [...rows].sort((a, b) => a.id - b.id);
  return [...byId.filter((r) => stationProblem(r)), ...byId.filter((r) => !stationProblem(r))].map((r) => r.id);
}
