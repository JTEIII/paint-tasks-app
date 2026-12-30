import {
  HISTORY_TAB,
  STALE_MESSAGE,
  type AddNoteData,
  type ApiResult,
  type CellValue,
  type HouseRecord,
  type ListData,
  type LoginData,
  type PctValue,
  type SetPctData,
  type TaskRecord,
  type WhoAmIData,
} from "./types.ts";
import {
  authError,
  clearPersonFailures,
  isGloballyLocked,
  isNameTooLong,
  isPersonLocked,
  isPinShape,
  isSessionExpired,
  knownPersonName,
  lockoutError,
  lookupPin,
  nameStillAllowed,
  parseLockouts,
  parsePinsJson,
  parseSessions,
  pruneLockouts,
  pruneSessions,
  randomToken,
  recordGlobalFailure,
  recordLoginFailure,
  sessionError,
  type AuthStore,
  type SessionRecord,
} from "./auth.ts";
import { formatMDY, formatTimestamp, isEmptyDate, todayPhoenix } from "./dates.ts";
import { appendNote, formatNoteLine, validateNoteText } from "./notes.ts";
import { isPctValue, pctHistoryValue, pctToSheetValue } from "./percent.ts";
import {
  isHouseTab,
  listHouses,
  parseHouseSheet,
  toHouseRecord,
  type SheetTable,
} from "./sheet.ts";
import { MemoryWorkbook } from "./memory-sheet.ts";

export interface HandlerClock {
  now(): Date;
}

export interface HandlerRuntime {
  clock: HandlerClock;
  randomBytes(length: number): Uint8Array;
  loadAuth(): AuthStore;
  saveAuth(store: AuthStore): void;
  loadSheets(): SheetTable[];
  getSheetValues(name: string): CellValue[][];
  hasSheet(name: string): boolean;
  setCell(sheet: string, row: number, col: number, value: CellValue): void;
  appendRow(sheet: string, values: CellValue[]): void;
  ensureHistory(): void;
  withLock<T>(fn: () => T): T;
}

export interface RequestBody {
  action?: unknown;
  token?: unknown;
  deviceId?: unknown;
  name?: unknown;
  pin?: unknown;
  house?: unknown;
  row?: unknown;
  task?: unknown;
  currentPct?: unknown;
  pct?: unknown;
  text?: unknown;
}

function ok<T>(data: T): ApiResult<T> {
  return { ok: true, status: 200, data };
}

function err(status: number, error: string): ApiResult<never> {
  return { ok: false, status, error };
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function requireSession(runtime: HandlerRuntime, body: RequestBody): ApiResult<{ name: string; store: AuthStore }> {
  const token = asString(body.token);
  if (!token) return sessionError();
  return runtime.withLock(() => {
    const store = runtime.loadAuth();
    const now = runtime.clock.now().getTime();
    const session = store.sessions[token];
    if (!session || isSessionExpired(session, now) || !nameStillAllowed(store.pins, session.name)) {
      if (session) {
        const sessions = { ...store.sessions };
        delete sessions[token];
        runtime.saveAuth({ ...store, sessions: pruneSessions(sessions, now) });
      }
      return sessionError();
    }
    const sessions = pruneSessions(
      {
        ...store.sessions,
        [token]: { ...session, lastSeenAt: now },
      },
      now,
    );
    const next = { ...store, sessions };
    runtime.saveAuth(next);
    return ok({ name: session.name, store: next });
  });
}

function seenPct(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return undefined;
  return n;
}

function findHouse(runtime: HandlerRuntime, house: string, now: Date) {
  if (!house || !isHouseTab(house) || !runtime.hasSheet(house)) return null;
  const values = runtime.getSheetValues(house);
  const parsed = parseHouseSheet(values, now);
  if (!parsed) return null;
  return { values, parsed };
}

function readTaskAt(
  runtime: HandlerRuntime,
  house: string,
  row: number,
  now: Date,
): { task: TaskRecord; columns: NonNullable<ReturnType<typeof parseHouseSheet>>["columns"] } | null {
  const found = findHouse(runtime, house, now);
  if (!found) return null;
  const task = found.parsed.tasks.find((t) => t.row === row);
  if (!task) return null;
  return { task, columns: found.parsed.columns };
}

function stale(): ApiResult<never> {
  return err(409, STALE_MESSAGE);
}

function writeHistory(
  runtime: HandlerRuntime,
  name: string,
  house: string,
  task: string,
  field: string,
  oldValue: string,
  newValue: string,
): void {
  runtime.ensureHistory();
  runtime.appendRow(HISTORY_TAB, [
    formatTimestamp(runtime.clock.now()),
    name,
    house,
    task,
    field,
    oldValue,
    newValue,
  ]);
}

function refreshedTask(runtime: HandlerRuntime, house: string, row: number): TaskRecord | null {
  const found = findHouse(runtime, house, runtime.clock.now());
  if (!found) return null;
  const record = toHouseRecord(house, found.parsed);
  return record.tasks.find((t) => t.row === row) ?? null;
}

function storageError(): ApiResult<never> {
  return err(503, "Could not sign in. Try again.");
}

export function handleLogin(runtime: HandlerRuntime, body: RequestBody): ApiResult<LoginData> {
  try {
    return runtime.withLock(() => {
      const name = asString(body.name).trim();
      const pin = asString(body.pin).trim();
      const now = runtime.clock.now().getTime();
      let store = runtime.loadAuth();
      store = pruneLockouts({ ...store, sessions: pruneSessions(store.sessions, now) }, now);
      if (isNameTooLong(name)) {
        store = recordGlobalFailure(store, now);
        runtime.saveAuth(store);
        if (isGloballyLocked(store, now)) return lockoutError();
        return err(400, "Name is too long.");
      }
      const known = knownPersonName(store.pins, name);
      if (isGloballyLocked(store, now) || (known && isPersonLocked(store, name, now))) {
        runtime.saveAuth(store);
        return lockoutError();
      }
      if (!name || !isPinShape(pin) || !lookupPin(store.pins, pin, name)) {
        store = known ? recordLoginFailure(store, name, now) : recordGlobalFailure(store, now);
        runtime.saveAuth(store);
        if (isGloballyLocked(store, now) || (known && isPersonLocked(store, name, now))) {
          return lockoutError();
        }
        return authError();
      }
      const mapped = lookupPin(store.pins, pin, name);
      if (!mapped) return authError();
      store = clearPersonFailures(store, mapped);
      const token = randomToken(runtime.randomBytes(24));
      const session: SessionRecord = { name: mapped, createdAt: now, lastSeenAt: now };
      store = {
        ...store,
        sessions: pruneSessions({ ...store.sessions, [token]: session }, now),
      };
      runtime.saveAuth(store);
      return ok({ token, name: mapped });
    });
  } catch {
    return storageError();
  }
}

export function handleWhoami(runtime: HandlerRuntime, body: RequestBody): ApiResult<WhoAmIData> {
  const session = requireSession(runtime, body);
  if (!session.ok) return session;
  return ok({ name: session.data.name });
}

export function handleList(runtime: HandlerRuntime, body: RequestBody): ApiResult<ListData> {
  const session = requireSession(runtime, body);
  if (!session.ok) return session;
  const houses = listHouses(runtime.loadSheets(), runtime.clock.now());
  return ok({ houses });
}

export function handleSetPct(runtime: HandlerRuntime, body: RequestBody): ApiResult<SetPctData> {
  const session = requireSession(runtime, body);
  if (!session.ok) return session;
  const house = asString(body.house);
  const taskName = asString(body.task);
  const row = typeof body.row === "number" ? body.row : Number(body.row);
  const pct = typeof body.pct === "number" ? body.pct : Number(body.pct);
  if (!house || !taskName || !Number.isInteger(row) || row < 1) {
    return err(400, "Missing task.");
  }
  if (!isPctValue(pct)) return err(400, "Pick 0, 25, 50, 75, or 100.");

  return runtime.withLock(() => {
    const now = runtime.clock.now();
    const current = readTaskAt(runtime, house, row, now);
    if (!current) return stale();
    if (current.task.task !== taskName) return stale();
    if ("currentPct" in body) {
      const seen = seenPct(body.currentPct);
      if (seen !== current.task.pct) return stale();
    }

    const oldPct = current.task.pct;
    const oldDone = current.task.doneDate;
    const pctCol = current.columns.pct;
    const doneCol = current.columns.doneDate;
    const values = runtime.getSheetValues(house);
    const doneRaw = values[row - 1]?.[doneCol];

    runtime.setCell(house, row, pctCol, pctToSheetValue(pct as PctValue));
    writeHistory(
      runtime,
      session.data.name,
      house,
      current.task.task,
      "% done",
      pctHistoryValue(oldPct),
      pctHistoryValue(pct),
    );

    if (pct === 100 && isEmptyDate(doneRaw)) {
      const newDone = formatMDY(todayPhoenix(now));
      runtime.setCell(house, row, doneCol, newDone);
      writeHistory(runtime, session.data.name, house, current.task.task, "Done date", oldDone, newDone);
    } else if (pct < 100 && !isEmptyDate(doneRaw)) {
      runtime.setCell(house, row, doneCol, "");
      writeHistory(runtime, session.data.name, house, current.task.task, "Done date", oldDone, "");
    }

    const task = refreshedTask(runtime, house, row);
    if (!task) return stale();
    return ok({ task });
  });
}

export function handleAddNote(runtime: HandlerRuntime, body: RequestBody): ApiResult<AddNoteData> {
  const session = requireSession(runtime, body);
  if (!session.ok) return session;
  const house = asString(body.house);
  const taskName = asString(body.task);
  const row = typeof body.row === "number" ? body.row : Number(body.row);
  if (!house || !taskName || !Number.isInteger(row) || row < 1) {
    return err(400, "Missing task.");
  }
  const note = validateNoteText(body.text);
  if (!note.ok) return err(400, note.error);

  return runtime.withLock(() => {
    const now = runtime.clock.now();
    const current = readTaskAt(runtime, house, row, now);
    if (!current) return stale();
    if (current.task.task !== taskName) return stale();

    const oldNotes = current.task.notes;
    const line = formatNoteLine(now, session.data.name, note.text);
    const newNotes = appendNote(oldNotes, line);
    runtime.setCell(house, row, current.columns.notes, newNotes);
    writeHistory(runtime, session.data.name, house, current.task.task, "Notes", oldNotes, newNotes);

    const task = refreshedTask(runtime, house, row);
    if (!task) return stale();
    return ok({ task });
  });
}

export function handleRequest(runtime: HandlerRuntime, body: RequestBody): ApiResult<unknown> {
  const action = asString(body.action);
  switch (action) {
    case "login":
      return handleLogin(runtime, body);
    case "whoami":
      return handleWhoami(runtime, body);
    case "list":
      return handleList(runtime, body);
    case "setPct":
      return handleSetPct(runtime, body);
    case "addNote":
      return handleAddNote(runtime, body);
    default:
      return err(400, "Unknown action.");
  }
}

export function authFromProperties(pinsJson: string | null, sessionsJson: string | null, lockoutsJson: string | null): AuthStore {
  const lockouts = parseLockouts(lockoutsJson);
  return {
    pins: parsePinsJson(pinsJson),
    sessions: parseSessions(sessionsJson),
    people: lockouts.people,
    global: lockouts.global,
  };
}

export function createMemoryRuntime(options: {
  workbook: MemoryWorkbook;
  auth: AuthStore;
  now: Date;
  randomBytes?: (length: number) => Uint8Array;
}): HandlerRuntime & {
  auth: AuthStore;
  workbook: MemoryWorkbook;
  lockCount: number;
  setNow(d: Date): void;
} {
  let now = options.now;
  let auth = options.auth;
  let tokenSeq = 0;
  const workbook = options.workbook;
  const runtime: HandlerRuntime & {
    auth: AuthStore;
    workbook: MemoryWorkbook;
    lockCount: number;
    setNow(d: Date): void;
  } = {
    auth,
    workbook,
    lockCount: 0,
    setNow(d: Date) {
      now = d;
    },
    clock: { now: () => now },
    randomBytes(length: number) {
      if (options.randomBytes) return options.randomBytes(length);
      const bytes = new Uint8Array(length);
      tokenSeq += 1;
      for (let i = 0; i < length; i++) bytes[i] = (tokenSeq * 31 + i * 17) % 256;
      return bytes;
    },
    loadAuth() {
      return auth;
    },
    saveAuth(store: AuthStore) {
      auth = store;
      runtime.auth = store;
    },
    loadSheets() {
      return workbook.tables();
    },
    getSheetValues(name: string) {
      return workbook.getValues(name);
    },
    hasSheet(name: string) {
      return workbook.hasSheet(name);
    },
    setCell(sheet, row, col, value) {
      workbook.setCell(sheet, row, col, value);
    },
    appendRow(sheet, values) {
      workbook.appendRow(sheet, values);
    },
    ensureHistory() {
      workbook.ensureSheet(HISTORY_TAB);
    },
    withLock(fn) {
      runtime.lockCount += 1;
      return fn();
    },
  };
  return runtime;
}

export function houseByName(houses: HouseRecord[], name: string): HouseRecord | undefined {
  return houses.find((h) => h.name === name);
}
