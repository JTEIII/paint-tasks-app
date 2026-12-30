import {
  HISTORY_HEADERS,
  HISTORY_TAB,
  IGNORE_TABS,
  type CellValue,
  type HouseRecord,
  type TaskRecord,
} from "./types.ts";
import { displayDate, isOverdue, parseSheetDate, ymdToIso } from "./dates.ts";
import { parsePct } from "./percent.ts";
import { splitPaint } from "./notes.ts";

export interface SheetTable {
  name: string;
  values: CellValue[][];
}

export interface ColumnMap {
  task: number;
  who: number;
  pct: number;
  paint: number;
  deadline: number;
  added: number;
  payroll: number;
  doneDate: number;
  notes: number;
}

export interface ParsedHouse {
  headerRow: number;
  columns: ColumnMap;
  tasks: TaskRecord[];
}

const HEADER_ALIASES: Record<keyof ColumnMap, string[]> = {
  task: ["task"],
  who: ["who"],
  pct: ["% done", "percent done", "%done"],
  paint: ["paint"],
  deadline: ["deadline"],
  added: ["added"],
  payroll: ["payroll line", "payroll"],
  doneDate: ["done date", "donedate"],
  notes: ["notes"],
};

export function isIgnoredTab(name: string): boolean {
  return (IGNORE_TABS as readonly string[]).includes(name);
}

export function isHouseTab(name: string): boolean {
  return !isIgnoredTab(name);
}

export function readableSheetNames(names: string[]): string[] {
  return names.filter((name) => isHouseTab(name));
}

export function cellText(value: CellValue): string {
  if (value == null) return "";
  if (value instanceof Date) return displayDate(value);
  return String(value).trim();
}

export function findHeaderRow(values: CellValue[][]): number {
  for (let r = 0; r < values.length; r++) {
    const row = values[r] ?? [];
    if (cellText(row[0]).toLowerCase() === "task") return r;
  }
  return -1;
}

export function mapColumns(headerRow: CellValue[]): ColumnMap | null {
  const found: Partial<ColumnMap> = {};
  for (let c = 0; c < headerRow.length; c++) {
    const label = cellText(headerRow[c]).toLowerCase();
    (Object.keys(HEADER_ALIASES) as (keyof ColumnMap)[]).forEach((key) => {
      if (found[key] != null) return;
      if (HEADER_ALIASES[key].includes(label)) found[key] = c;
    });
  }
  const required: (keyof ColumnMap)[] = [
    "task",
    "who",
    "pct",
    "paint",
    "deadline",
    "added",
    "payroll",
    "doneDate",
    "notes",
  ];
  for (const key of required) {
    if (found[key] == null) return null;
  }
  return found as ColumnMap;
}

export function parseHouseSheet(values: CellValue[][], now: Date): ParsedHouse | null {
  const headerIdx = findHeaderRow(values);
  if (headerIdx < 0) return null;
  const columns = mapColumns(values[headerIdx] ?? []);
  if (!columns) return null;
  const tasks: TaskRecord[] = [];
  for (let r = headerIdx + 1; r < values.length; r++) {
    const row = values[r] ?? [];
    const task = cellText(row[columns.task]);
    if (!task) continue;
    const pct = parsePct(row[columns.pct]);
    const deadlineRaw = row[columns.deadline];
    const deadlineYmd = parseSheetDate(deadlineRaw);
    const paint = cellText(row[columns.paint]);
    const done = pct === 100;
    tasks.push({
      row: r + 1,
      task,
      who: cellText(row[columns.who]),
      pct,
      paint,
      paintLines: splitPaint(paint),
      deadline: displayDate(deadlineRaw),
      deadlineIso: deadlineYmd ? ymdToIso(deadlineYmd) : null,
      added: displayDate(row[columns.added]),
      doneDate: displayDate(row[columns.doneDate]),
      notes: row[columns.notes] == null ? "" : String(row[columns.notes]),
      done,
      overdue: isOverdue(deadlineRaw, pct, now),
    });
  }
  return { headerRow: headerIdx + 1, columns, tasks };
}

export function sortTasks(tasks: TaskRecord[]): TaskRecord[] {
  const open = tasks.filter((t) => !t.done);
  const done = tasks.filter((t) => t.done);
  open.sort((a, b) => {
    if (a.deadlineIso && b.deadlineIso) {
      if (a.deadlineIso < b.deadlineIso) return -1;
      if (a.deadlineIso > b.deadlineIso) return 1;
      return a.row - b.row;
    }
    if (a.deadlineIso && !b.deadlineIso) return -1;
    if (!a.deadlineIso && b.deadlineIso) return 1;
    return a.row - b.row;
  });
  done.sort((a, b) => a.row - b.row);
  return [...open, ...done];
}

export function toHouseRecord(name: string, parsed: ParsedHouse): HouseRecord {
  const tasks = sortTasks(parsed.tasks);
  const done = tasks.filter((t) => t.done).length;
  return {
    name,
    open: tasks.length - done,
    done,
    tasks,
  };
}

export function listHouses(sheets: SheetTable[], now: Date): HouseRecord[] {
  const houses: HouseRecord[] = [];
  for (const sheet of sheets) {
    if (!isHouseTab(sheet.name)) continue;
    const parsed = parseHouseSheet(sheet.values, now);
    if (!parsed) continue;
    houses.push(toHouseRecord(sheet.name, parsed));
  }
  return houses;
}

export function historyHeaderRow(): string[] {
  return [...HISTORY_HEADERS];
}

export function isHistoryTab(name: string): boolean {
  return name === HISTORY_TAB;
}
