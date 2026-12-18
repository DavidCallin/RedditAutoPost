/** Durées : stockées en millisecondes, saisies et affichées dans l'unité choisie. */

export const DURATION_UNITS = [
  { value: 'ms', label: 'ms', factor: 1 },
  { value: 's', label: 'secondes', factor: 1000 },
  { value: 'min', label: 'minutes', factor: 60_000 },
  { value: 'h', label: 'heures', factor: 3_600_000 },
] as const;

export type DurationUnit = typeof DURATION_UNITS[number]['value'];

export const MAX_DURATION_MS = 24 * 3_600_000;

export function toMs(value: number, unit: string): number {
  const factor = DURATION_UNITS.find(u => u.value === unit)?.factor ?? 1;
  return Math.round(value * factor);
}

/** Plus grande unité qui représente la valeur sans décimale (600000 → 10 min). */
export function splitDuration(ms: number): { value: number; unit: DurationUnit } {
  for (const u of [...DURATION_UNITS].reverse()) {
    if (ms > 0 && ms % u.factor === 0) return { value: ms / u.factor, unit: u.value };
  }
  return { value: ms, unit: 'ms' };
}

/** 750000 → « 12 min 30 s » */
export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} ms`;
  const totalS = Math.round(ms / 1000);
  const h = Math.floor(totalS / 3600);
  const m = Math.floor((totalS % 3600) / 60);
  const s = totalS % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h} h`);
  if (m) parts.push(`${m} min`);
  if (s && !h) parts.push(`${s} s`);
  return parts.join(' ') || '0 s';
}
