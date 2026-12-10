import type { AtkTable, Mode } from '../types';

/** Clamp any number to an integer step 0..10. */
export function clampStep(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(10, Math.round(n)));
}

/**
 * Index of the column in settings.atk_table for a step.
 * Columns are labelled like "0-4", "5", … "10" so the table stays editable from AdminSettings.
 */
export function atkColumn(step: number, table: AtkTable): number {
  const s = clampStep(step);
  for (let i = 0; i < table.steps.length; i++) {
    const label = table.steps[i];
    const [a, b] = label.split('-').map((x) => Number(x.trim()));
    const lo = a;
    const hi = Number.isFinite(b) ? b : a;
    if (s >= lo && s <= hi) return i;
  }
  throw new Error(`atk_table has no column for step ${s}`);
}

/** ATK for a step in the mode's row (GDD v0.3 section 3). */
export function atkFor(step: number, mode: Mode, table: AtkTable): number {
  const row = table[mode];
  if (!row) throw new Error(`atk_table has no row for mode ${mode}`);
  return row[atkColumn(step, table)];
}

/** Highest ATK of a mode (shown on the Mode screen). */
export function maxAtk(mode: Mode, table: AtkTable): number {
  return Math.max(...table[mode]);
}

export function maxAtkByMode(table: AtkTable): Record<Mode, number> {
  return { easy: maxAtk('easy', table), medium: maxAtk('medium', table), hard: maxAtk('hard', table) };
}
