import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MemoryWorkbook } from "../../shared/memory-sheet.ts";
import { createMemoryRuntime } from "../../shared/handlers.ts";
import type { SheetTable } from "../../shared/sheet.ts";
import type { CellValue } from "../../shared/types.ts";
import { emptyAuth, type AuthStore } from "../../shared/auth.ts";

const fixture = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../fixtures/sheet.json"), "utf8"),
) as { sheets: { name: string; values: CellValue[][] }[] };

export const FIXTURE_NOW = new Date("2026-09-30T18:00:00Z");

export function fictionalPin(digits: number[]): string {
  return digits.map((d) => String(d)).join("");
}

export const PAINTER_A_PIN = fictionalPin([2, 4, 6, 8]);
export const PAINTER_B_PIN = fictionalPin([1, 3, 5, 7]);

export function fixtureTables(): SheetTable[] {
  return fixture.sheets.map((sheet) => ({
    name: sheet.name,
    values: sheet.values as CellValue[][],
  }));
}

export function fixtureAuth(): AuthStore {
  return emptyAuth({
    [PAINTER_A_PIN]: "Painter A",
    [PAINTER_B_PIN]: "Painter B",
  });
}

export function makeRuntime(now = FIXTURE_NOW) {
  const workbook = new MemoryWorkbook(fixtureTables());
  const runtime = createMemoryRuntime({
    workbook,
    auth: fixtureAuth(),
    now,
  });
  return runtime;
}

export async function loginAs(
  runtime: ReturnType<typeof makeRuntime>,
  name: string,
  pin: string,
  deviceId = "device-1",
) {
  const { handleRequest } = await import("../../shared/handlers.ts");
  return handleRequest(runtime, { action: "login", name, pin, deviceId });
}
