import { TIMEZONE, type CellValue } from "./types.ts";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MDY_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

export interface Ymd {
  y: number;
  m: number;
  d: number;
}

export function phoenixParts(now: Date): Ymd & { hh: number; mm: number; ss: number } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  });
  const parts = fmt.formatToParts(now);
  const get = (type: string): number => {
    const part = parts.find((p) => p.type === type);
    return part ? Number(part.value) : 0;
  };
  return {
    y: get("year"),
    m: get("month"),
    d: get("day"),
    hh: get("hour"),
    mm: get("minute"),
    ss: get("second"),
  };
}

export function todayPhoenix(now: Date): Ymd {
  const p = phoenixParts(now);
  return { y: p.y, m: p.m, d: p.d };
}

export function formatMDY(ymd: Ymd): string {
  return `${ymd.m}/${ymd.d}/${ymd.y}`;
}

export function formatMD(ymd: Ymd): string {
  return `${ymd.m}/${ymd.d}`;
}

export function formatTimestamp(now: Date): string {
  const p = phoenixParts(now);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.y}-${pad(p.m)}-${pad(p.d)} ${pad(p.hh)}:${pad(p.mm)}:${pad(p.ss)}`;
}

export function ymdToIso(ymd: Ymd): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${ymd.y}-${pad(ymd.m)}-${pad(ymd.d)}`;
}

export function compareYmd(a: Ymd, b: Ymd): number {
  if (a.y !== b.y) return a.y - b.y;
  if (a.m !== b.m) return a.m - b.m;
  return a.d - b.d;
}

function fromDateObject(value: Date): Ymd | null {
  if (Number.isNaN(value.getTime())) return null;
  return todayPhoenix(value);
}

function fromSerial(serial: number): Ymd | null {
  if (!Number.isFinite(serial) || serial < 1) return null;
  const utc = Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000;
  const d = new Date(utc);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
}

export function parseSheetDate(value: CellValue): Ymd | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) return fromDateObject(value);
  if (typeof value === "number") return fromSerial(value);
  if (typeof value !== "string") return null;
  const s = value.trim();
  if (!s) return null;
  const iso = ISO_DATE.exec(s);
  if (iso) {
    return { y: Number(iso[1]), m: Number(iso[2]), d: Number(iso[3]) };
  }
  const mdy = MDY_DATE.exec(s);
  if (mdy) {
    return { y: Number(mdy[3]), m: Number(mdy[1]), d: Number(mdy[2]) };
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime()) && /[a-zA-Z]/.test(s)) {
    return fromDateObject(parsed);
  }
  return null;
}

export function displayDate(value: CellValue): string {
  const ymd = parseSheetDate(value);
  if (ymd) return formatMDY(ymd);
  if (value == null) return "";
  return String(value).trim();
}

export function isEmptyDate(value: CellValue): boolean {
  if (value == null) return true;
  if (typeof value === "string") return value.trim() === "";
  return false;
}

export function isOverdue(deadline: CellValue, pct: number | null, now: Date): boolean {
  if (pct != null && pct >= 100) return false;
  const due = parseSheetDate(deadline);
  if (!due) return false;
  return compareYmd(due, todayPhoenix(now)) < 0;
}
