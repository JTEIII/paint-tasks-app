import { describe, expect, it } from "vitest";
import { fixtureTables, FIXTURE_NOW } from "./helpers.ts";
import {
  findHeaderRow,
  isHouseTab,
  listHouses,
  mapColumns,
  parseHouseSheet,
  readableSheetNames,
} from "../../shared/sheet.ts";
import { formatPctLabel, parsePct } from "../../shared/percent.ts";
import { parseSheetDate, displayDate, isOverdue } from "../../shared/dates.ts";
import { appendNote, formatNoteLine, splitPaint } from "../../shared/notes.ts";

describe("sheet layout", () => {
  it("ignores non-house tabs", () => {
    expect(isHouseTab("Summary")).toBe(false);
    expect(isHouseTab("How this works")).toBe(false);
    expect(isHouseTab("_Lists")).toBe(false);
    expect(isHouseTab("History")).toBe(false);
    expect(isHouseTab("Example Ave")).toBe(true);
  });

  it("finds the header on row 2 for Example Ave", () => {
    const sheet = fixtureTables().find((s) => s.name === "Example Ave");
    expect(sheet).toBeTruthy();
    expect(findHeaderRow(sheet!.values)).toBe(1);
  });

  it("finds the header when extra lines sit above it", () => {
    const sheet = fixtureTables().find((s) => s.name === "Sample Street");
    expect(findHeaderRow(sheet!.values)).toBe(2);
    const cols = mapColumns(sheet!.values[2]!);
    expect(cols?.notes).toBe(8);
    expect(cols?.pct).toBe(2);
  });

  it("lists houses with open and done counts and skips blank extra lines", () => {
    const houses = listHouses(fixtureTables(), FIXTURE_NOW);
    expect(houses.map((h) => h.name)).toEqual(["Example Ave", "Sample Street", "Placeholder Rd"]);
    const example = houses[0]!;
    expect(example.open).toBe(3);
    expect(example.done).toBe(1);
    expect(example.tasks.map((t) => t.task)).toEqual([
      "Living room walls",
      "Hall bath",
      "Exterior trim",
      "Garage ceiling",
    ]);
  });

  it("sorts open tasks by deadline then sheet order", () => {
    const houses = listHouses(fixtureTables(), FIXTURE_NOW);
    const example = houses.find((h) => h.name === "Example Ave")!;
    const open = example.tasks.filter((t) => !t.done).map((t) => t.task);
    expect(open).toEqual(["Living room walls", "Hall bath", "Exterior trim"]);
  });

  it("reads a task on row 21 after extra blank lines", () => {
    const sheet = fixtureTables().find((s) => s.name === "Placeholder Rd")!;
    const parsed = parseHouseSheet(sheet.values, FIXTURE_NOW)!;
    const gate = parsed.tasks.find((t) => t.task === "Side gate");
    expect(gate?.row).toBe(21);
  });

  it("splits paint on pipes", () => {
    expect(splitPaint("Walls: Cashmere eggshell · Example White SW 0000 | Ceilings: flat Example White SW 0000")).toEqual([
      "Walls: Cashmere eggshell · Example White SW 0000",
      "Ceilings: flat Example White SW 0000",
    ]);
  });
});

describe("percent and dates", () => {
  it("keeps a blank percent blank and shows 0 percent as 0%", () => {
    expect(formatPctLabel(null)).toBe("");
    expect(formatPctLabel(0)).toBe("0%");
  });

  it("does not include ignored tabs in the readable sheet list", () => {
    expect(readableSheetNames(["Example Ave", "Summary", "How this works", "_Lists", "History"])).toEqual([
      "Example Ave",
    ]);
  });

  it("parses stored percents and strings", () => {
    expect(parsePct(0.5)).toBe(50);
    expect(parsePct(1)).toBe(100);
    expect(parsePct("75%")).toBe(75);
    expect(parsePct(0)).toBe(0);
    expect(parsePct("")).toBeNull();
    expect(parsePct(null)).toBeNull();
  });

  it("parses mixed date formats", () => {
    expect(displayDate("9/24/2026")).toBe("9/24/2026");
    expect(displayDate("2026-09-29")).toBe("9/29/2026");
    expect(parseSheetDate(new Date("2026-09-29T12:00:00Z"))).toEqual({ y: 2026, m: 9, d: 29 });
  });

  it("marks overdue only when not 100%", () => {
    expect(isOverdue("9/24/2026", 50, FIXTURE_NOW)).toBe(true);
    expect(isOverdue("9/24/2026", 100, FIXTURE_NOW)).toBe(false);
    expect(isOverdue("10/2/2026", 25, FIXTURE_NOW)).toBe(false);
  });
});

describe("notes", () => {
  it("appends a note line and keeps existing text", () => {
    const line = formatNoteLine(FIXTURE_NOW, "Painter A", "Need more tape");
    expect(line).toBe("— 9/30 Painter A: Need more tape");
    expect(appendNote("Primer done", line)).toBe("Primer done\n— 9/30 Painter A: Need more tape");
    expect(appendNote("", line)).toBe(line);
  });
});
