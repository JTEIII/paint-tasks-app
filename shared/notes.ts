import { NOTE_MAX_CHARS } from "./types.ts";
import { formatMD, todayPhoenix } from "./dates.ts";

export function splitPaint(paint: string): string[] {
  return paint
    .split("|")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

export function validateNoteText(text: unknown): { ok: true; text: string } | { ok: false; error: string } {
  if (typeof text !== "string") return { ok: false, error: "Note text is required." };
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, error: "Note text is required." };
  if (trimmed.length > NOTE_MAX_CHARS) {
    return { ok: false, error: `Notes can be at most ${NOTE_MAX_CHARS} characters.` };
  }
  return { ok: true, text: trimmed };
}

export function formatNoteLine(now: Date, name: string, text: string): string {
  return `— ${formatMD(todayPhoenix(now))} ${name}: ${text}`;
}

export function appendNote(existing: string, line: string): string {
  const current = existing.replace(/\s+$/u, "");
  if (!current) return line;
  return `${current}\n${line}`;
}
