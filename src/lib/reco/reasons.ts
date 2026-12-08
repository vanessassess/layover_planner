/* "Why this fits you" lines written ahead of time by the local model (scripts/explain.ts → src/data/reasons.json).
   One line per stop and interest, plus a general one. Pure lookup, so it runs in the browser and costs nothing. */
import type { Activity, Interest } from '@/data/catalog';
import reasons from '@/data/reasons.json';

export type ReasonFile = { model: string; generatedAt: string; items: Record<string, Partial<Record<Interest | 'general', string>>> };
const FILE = reasons as ReasonFile;

/** The line for the traveller's interest that this stop serves best (its tags are listed most-relevant first);
    the general line when none match; the catalog description for a stop that has no lines yet. */
export function reasonFor(a: Activity, interests: Interest[], file: ReasonFile = FILE): string {
  const lines = file.items[a.id];
  if (!lines) return a.kind;
  const match = a.tags.find((t) => interests.includes(t) && lines[t]);
  return (match && lines[match]) || lines.general || a.kind;
}
