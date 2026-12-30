import { HISTORY_TAB, type CellValue } from "./types.ts";
import { historyHeaderRow, type SheetTable } from "./sheet.ts";

export interface WriteLog {
  sheet: string;
  row: number;
  col: number;
  value: CellValue;
  kind: "set" | "append" | "create";
}

export class MemoryWorkbook {
  sheets: Map<string, CellValue[][]>;
  writes: WriteLog[] = [];

  constructor(tables: SheetTable[]) {
    this.sheets = new Map(tables.map((t) => [t.name, t.values.map((row) => [...row])]));
  }

  names(): string[] {
    return [...this.sheets.keys()];
  }

  tables(): SheetTable[] {
    return this.names().map((name) => ({ name, values: this.getValues(name) }));
  }

  getValues(name: string): CellValue[][] {
    const sheet = this.sheets.get(name);
    if (!sheet) return [];
    return sheet.map((row) => [...row]);
  }

  getCell(name: string, row: number, col: number): CellValue {
    const sheet = this.sheets.get(name);
    if (!sheet) return "";
    return sheet[row - 1]?.[col] ?? "";
  }

  setCell(name: string, row: number, col: number, value: CellValue): void {
    const sheet = this.ensureSheet(name);
    while (sheet.length < row) sheet.push([]);
    const line = sheet[row - 1] ?? [];
    while (line.length <= col) line.push("");
    line[col] = value;
    sheet[row - 1] = line;
    this.writes.push({ sheet: name, row, col, value, kind: "set" });
  }

  appendRow(name: string, values: CellValue[]): void {
    const sheet = this.ensureSheet(name);
    sheet.push([...values]);
    this.writes.push({
      sheet: name,
      row: sheet.length,
      col: 0,
      value: values.map((v) => (v == null ? "" : String(v))).join(" | "),
      kind: "append",
    });
  }

  ensureSheet(name: string): CellValue[][] {
    let sheet = this.sheets.get(name);
    if (!sheet) {
      sheet = [];
      this.sheets.set(name, sheet);
      this.writes.push({ sheet: name, row: 0, col: 0, value: name, kind: "create" });
      if (name === HISTORY_TAB) {
        sheet.push([...historyHeaderRow()]);
      }
    }
    return sheet;
  }

  hasSheet(name: string): boolean {
    return this.sheets.has(name);
  }
}

export function cloneTables(tables: SheetTable[]): SheetTable[] {
  return tables.map((t) => ({
    name: t.name,
    values: t.values.map((row) => [...row]),
  }));
}
