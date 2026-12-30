export const IGNORE_TABS = ["Summary", "How this works", "_Lists", "History"] as const;

export const HISTORY_TAB = "History";

export const HISTORY_HEADERS = [
  "timestamp",
  "name",
  "house",
  "task",
  "field",
  "old value",
  "new value",
] as const;

export const TASK_HEADERS = [
  "Task",
  "Who",
  "% done",
  "Paint",
  "Deadline",
  "Added",
  "Payroll line",
  "Done date",
  "Notes",
] as const;

export const PCT_VALUES = [0, 25, 50, 75, 100] as const;
export type PctValue = (typeof PCT_VALUES)[number];

export const NOTE_MAX_CHARS = 500;
export const PIN_LENGTH = 4;
export const NAME_MAX_CHARS = 40;
export const LOCKOUT_FAILS = 5;
export const GLOBAL_LOCKOUT_FAILS = 20;
export const LOCKOUT_MS = 15 * 60 * 1000;
export const SESSION_IDLE_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_CAP = 40;
export const TIMEZONE = "America/Phoenix";

export const STALE_MESSAGE = "Sheet changed, refresh";

export type CellValue = string | number | boolean | Date | null | undefined;

export interface TaskRecord {
  row: number;
  task: string;
  who: string;
  pct: number | null;
  paint: string;
  paintLines: string[];
  deadline: string;
  deadlineIso: string | null;
  added: string;
  doneDate: string;
  notes: string;
  done: boolean;
  overdue: boolean;
}

export interface HouseRecord {
  name: string;
  open: number;
  done: number;
  tasks: TaskRecord[];
}

export interface HistoryEntry {
  timestamp: string;
  name: string;
  house: string;
  task: string;
  field: string;
  oldValue: string;
  newValue: string;
}

export interface ApiOk<T> {
  ok: true;
  status: 200;
  data: T;
}

export interface ApiErr {
  ok: false;
  status: number;
  error: string;
}

export type ApiResult<T> = ApiOk<T> | ApiErr;

export interface ListData {
  houses: HouseRecord[];
}

export interface WhoAmIData {
  name: string;
}

export interface LoginData {
  token: string;
  name: string;
}

export interface SetPctData {
  task: TaskRecord;
}

export interface AddNoteData {
  task: TaskRecord;
}
