import { PCT_VALUES, type CellValue, type PctValue } from "./types.ts";

export function isPctValue(value: unknown): value is PctValue {
  return typeof value === "number" && (PCT_VALUES as readonly number[]).includes(value);
}

export function parsePct(value: CellValue): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "boolean") return value ? 100 : 0;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    if (value >= 0 && value <= 1) return snapPct(Math.round(value * 100));
    return snapPct(Math.round(value));
  }
  if (value instanceof Date) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  const hasPercent = raw.endsWith("%");
  const n = Number(hasPercent ? raw.slice(0, -1).trim() : raw);
  if (!Number.isFinite(n)) return null;
  if (!hasPercent && n >= 0 && n <= 1) return snapPct(Math.round(n * 100));
  return snapPct(Math.round(n));
}

function snapPct(n: number): number {
  if ((PCT_VALUES as readonly number[]).includes(n)) return n;
  let best: number = PCT_VALUES[0];
  let bestDist = Math.abs(n - best);
  for (const v of PCT_VALUES) {
    const dist = Math.abs(n - v);
    if (dist < bestDist) {
      best = v;
      bestDist = dist;
    }
  }
  return best;
}

export function pctToSheetValue(pct: PctValue): number {
  return pct / 100;
}

export function formatPct(pct: number): string {
  return `${pct}%`;
}

export function formatPctLabel(pct: number | null): string {
  return pct == null ? "" : `${pct}%`;
}

export function pctHistoryValue(pct: number | null): string {
  return pct == null ? "" : `${pct}%`;
}
