/**
 * Thin Apps Script adapter. Business rules live in shared/ and are bundled in.
 * Writes only: % done, Done date, Notes on house task rows, plus History rows.
 */

import {
  authFromProperties,
  handleRequest,
  type HandlerRuntime,
  type RequestBody,
} from "../../shared/handlers.ts";
import { HISTORY_TAB, type CellValue } from "../../shared/types.ts";
import { historyHeaderRow, isHouseTab, readableSheetNames } from "../../shared/sheet.ts";
import {
  pruneSessions,
  revokeSessionsForName,
  type AuthStore,
} from "../../shared/auth.ts";

const PINS_KEY = "PINS";
const SESSIONS_KEY = "SESSIONS";
const LOCKOUTS_KEY = "LOCKOUTS";

function props(): GoogleAppsScript.Properties.Properties {
  return PropertiesService.getScriptProperties();
}

function jsonOut(payload: unknown): GoogleAppsScript.Content.TextOutput {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function spreadsheet(): GoogleAppsScript.Spreadsheet.Spreadsheet {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function sheetByName(name: string): GoogleAppsScript.Spreadsheet.Sheet | null {
  return spreadsheet().getSheetByName(name);
}

function readValues(name: string): CellValue[][] {
  if (!isHouseTab(name)) return [];
  const sheet = sheetByName(name);
  if (!sheet) return [];
  const range = sheet.getDataRange();
  return range.getValues() as CellValue[][];
}

function loadAuth(): AuthStore {
  const p = props();
  const pins = p.getProperty(PINS_KEY);
  const sessions = p.getProperty(SESSIONS_KEY);
  const lockouts = p.getProperty(LOCKOUTS_KEY);
  return authFromProperties(pins, sessions, lockouts);
}

function saveAuth(store: AuthStore): void {
  const sessions = pruneSessions(store.sessions, Date.now());
  const p = props();
  p.setProperty(SESSIONS_KEY, JSON.stringify(sessions));
  p.setProperty(LOCKOUTS_KEY, JSON.stringify({ people: store.people, global: store.global }));
}

function withDocumentLock<T>(fn: () => T): T {
  const lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function randomBytesFromUuids(length: number): Uint8Array {
  const out = new Uint8Array(length);
  let filled = 0;
  let round = 0;
  while (filled < length) {
    const material = `${Utilities.getUuid()}:${Utilities.getUuid()}:${Utilities.getUuid()}:${round}`;
    const digest = Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      material,
      Utilities.Charset.UTF_8,
    );
    for (let i = 0; i < digest.length && filled < length; i++) {
      out[filled] = (digest[i] as number) & 0xff;
      filled += 1;
    }
    round += 1;
  }
  return out;
}

function runtime(): HandlerRuntime {
  return {
    clock: { now: () => new Date() },
    randomBytes(length: number) {
      return randomBytesFromUuids(length);
    },
    loadAuth,
    saveAuth,
    loadSheets() {
      const sheets = spreadsheet().getSheets();
      const names = readableSheetNames(sheets.map((sheet) => sheet.getName()));
      return names.map((name) => ({
        name,
        values: readValues(name),
      }));
    },
    getSheetValues(name: string) {
      return readValues(name);
    },
    hasSheet(name: string) {
      return isHouseTab(name) && sheetByName(name) != null;
    },
    setCell(sheetName: string, row: number, col: number, value: CellValue) {
      if (!isHouseTab(sheetName)) throw new Error("Refusing to write a protected tab");
      const sheet = sheetByName(sheetName);
      if (!sheet) throw new Error("Missing sheet");
      sheet.getRange(row, col + 1).setValue(value as string | number);
    },
    appendRow(sheetName: string, values: CellValue[]) {
      if (sheetName !== HISTORY_TAB) throw new Error("Refusing to append outside History");
      const sheet = sheetByName(sheetName);
      if (!sheet) throw new Error("Missing sheet");
      sheet.appendRow(values as string[]);
    },
    ensureHistory() {
      const ss = spreadsheet();
      let sheet = ss.getSheetByName(HISTORY_TAB);
      if (!sheet) {
        sheet = ss.insertSheet(HISTORY_TAB);
        sheet.getRange(1, 1, 1, historyHeaderRow().length).setValues([historyHeaderRow()]);
      } else if (sheet.getLastRow() === 0) {
        sheet.getRange(1, 1, 1, historyHeaderRow().length).setValues([historyHeaderRow()]);
      }
    },
    withLock<T>(fn: () => T): T {
      return withDocumentLock(fn);
    },
  };
}

function parseBody(e: GoogleAppsScript.Events.DoPost | undefined): RequestBody {
  const raw = e?.postData?.contents || "{}";
  try {
    return JSON.parse(raw) as RequestBody;
  } catch {
    return {};
  }
}

function doPost(e: GoogleAppsScript.Events.DoPost): GoogleAppsScript.Content.TextOutput {
  try {
    const result = handleRequest(runtime(), parseBody(e));
    return jsonOut(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Server error";
    return jsonOut({ ok: false, status: 500, error: message });
  }
}

function doGet(): GoogleAppsScript.Content.TextOutput {
  return jsonOut({ ok: true, status: 200, data: { service: "paint-tasks-app" } });
}

function revokeSessionsFor(name: string): number {
  const person = String(name || "").trim();
  if (!person) {
    throw new Error("Type the person's name in quotes before you run revokeSessionsFor.");
  }
  return withDocumentLock(() => {
    const result = revokeSessionsForName(loadAuth(), person);
    saveAuth(result.store);
    return result.removed;
  });
}

const globalScope = globalThis as typeof globalThis & {
  doPost: typeof doPost;
  doGet: typeof doGet;
  revokeSessionsFor: typeof revokeSessionsFor;
};
globalScope.doPost = doPost;
globalScope.doGet = doGet;
globalScope.revokeSessionsFor = revokeSessionsFor;
