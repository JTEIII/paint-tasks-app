import {
  GLOBAL_LOCKOUT_FAILS,
  LOCKOUT_FAILS,
  LOCKOUT_MS,
  NAME_MAX_CHARS,
  PIN_LENGTH,
  SESSION_CAP,
  SESSION_IDLE_MS,
  type ApiErr,
} from "./types.ts";

export interface SessionRecord {
  name: string;
  createdAt: number;
  lastSeenAt: number;
}

export interface PersonLock {
  fails: number;
  lockedUntil: number;
  updatedAt: number;
}

export interface GlobalLock {
  fails: number;
  windowStart: number;
  lockedUntil: number;
}

export interface AuthStore {
  pins: Record<string, string>;
  sessions: Record<string, SessionRecord>;
  people: Record<string, PersonLock>;
  global: GlobalLock;
}

export function emptyGlobal(): GlobalLock {
  return { fails: 0, windowStart: 0, lockedUntil: 0 };
}

export function emptyAuth(pins: Record<string, string> = {}): AuthStore {
  return { pins, sessions: {}, people: {}, global: emptyGlobal() };
}

export function parsePinsJson(raw: string | null | undefined): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [pin, name] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof name === "string" && name.trim() && isPinShape(pin)) {
        out[pin] = name.trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function isPinShape(pin: unknown): pin is string {
  return typeof pin === "string" && new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin);
}

export function namesMatch(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function personKey(name: string): string {
  const key = name.trim().toLowerCase();
  return key || "__blank__";
}

export function lookupPin(pins: Record<string, string>, pin: string, name: string): string | null {
  const mapped = pins[pin];
  if (!mapped) return null;
  if (!namesMatch(mapped, name)) return null;
  return mapped;
}

export function nameStillAllowed(pins: Record<string, string>, name: string): boolean {
  return Object.values(pins).some((n) => namesMatch(n, name));
}

export function knownPersonName(pins: Record<string, string>, name: string): string | null {
  const match = Object.values(pins).find((n) => namesMatch(n, name));
  return match ?? null;
}

export function isNameTooLong(name: string): boolean {
  return name.trim().length > NAME_MAX_CHARS;
}

export function isSessionExpired(session: SessionRecord, now: number): boolean {
  const lastSeen = session.lastSeenAt || session.createdAt || 0;
  return now - lastSeen >= SESSION_IDLE_MS;
}

export function normalizeSession(raw: unknown): SessionRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Partial<SessionRecord>;
  if (typeof rec.name !== "string" || !rec.name.trim()) return null;
  const createdAt = typeof rec.createdAt === "number" ? rec.createdAt : 0;
  const lastSeenAt = typeof rec.lastSeenAt === "number" ? rec.lastSeenAt : createdAt;
  return { name: rec.name, createdAt, lastSeenAt };
}

export function pruneSessions(
  sessions: Record<string, SessionRecord>,
  now: number,
): Record<string, SessionRecord> {
  const live = Object.entries(sessions).filter(([, session]) => !isSessionExpired(session, now));
  live.sort((a, b) => {
    const seen = b[1].lastSeenAt - a[1].lastSeenAt;
    if (seen !== 0) return seen;
    return b[1].createdAt - a[1].createdAt;
  });
  return Object.fromEntries(live.slice(0, SESSION_CAP));
}

export function revokeSessionsForName(
  store: AuthStore,
  name: string,
): { store: AuthStore; removed: number } {
  const sessions: Record<string, SessionRecord> = {};
  let removed = 0;
  for (const [token, session] of Object.entries(store.sessions)) {
    if (namesMatch(session.name, name)) {
      removed += 1;
      continue;
    }
    sessions[token] = session;
  }
  return { store: { ...store, sessions }, removed };
}

export function isPersonLocked(store: AuthStore, name: string, now: number): boolean {
  const rec = store.people[personKey(name)];
  return !!rec && rec.lockedUntil > now;
}

export function isGloballyLocked(store: AuthStore, now: number): boolean {
  return store.global.lockedUntil > now;
}

function freshGlobal(global: GlobalLock, now: number): GlobalLock {
  if (global.lockedUntil > now) return global;
  if (!global.windowStart || now - global.windowStart >= LOCKOUT_MS) {
    return { fails: 0, windowStart: now, lockedUntil: 0 };
  }
  return { ...global, lockedUntil: 0 };
}

export function pruneLockouts(store: AuthStore, now: number): AuthStore {
  const known = new Set(Object.values(store.pins).map((name) => personKey(name)));
  const people: Record<string, PersonLock> = {};
  for (const [key, rec] of Object.entries(store.people)) {
    if (!known.has(key)) continue;
    if (rec.lockedUntil > now) {
      people[key] = rec;
      continue;
    }
    if (rec.lockedUntil > 0) continue;
    const updatedAt = rec.updatedAt || 0;
    if (rec.fails > 0 && updatedAt > 0 && now - updatedAt < LOCKOUT_MS) {
      people[key] = rec;
    }
  }
  let global = store.global;
  if (global.lockedUntil > 0 && global.lockedUntil <= now) {
    global = emptyGlobal();
  } else if (global.lockedUntil <= now && global.windowStart > 0 && now - global.windowStart >= LOCKOUT_MS) {
    global = emptyGlobal();
  }
  return { ...store, people, global };
}

export function recordPersonFailure(store: AuthStore, name: string, now: number): AuthStore {
  if (!knownPersonName(store.pins, name)) return store;
  const key = personKey(name);
  const current = store.people[key] ?? { fails: 0, lockedUntil: 0, updatedAt: 0 };
  if (current.lockedUntil > now) return store;
  const baseFails = current.lockedUntil > 0 && current.lockedUntil <= now ? 0 : current.fails;
  const fails = baseFails + 1;
  const lockedUntil = fails >= LOCKOUT_FAILS ? now + LOCKOUT_MS : 0;
  return {
    ...store,
    people: {
      ...store.people,
      [key]: { fails: lockedUntil ? 0 : fails, lockedUntil, updatedAt: now },
    },
  };
}

export function recordGlobalFailure(store: AuthStore, now: number): AuthStore {
  const global = freshGlobal(store.global, now);
  if (global.lockedUntil > now) return { ...store, global };
  const fails = global.fails + 1;
  if (fails >= GLOBAL_LOCKOUT_FAILS) {
    return {
      ...store,
      global: { fails: 0, windowStart: now, lockedUntil: now + LOCKOUT_MS },
    };
  }
  return { ...store, global: { ...global, fails } };
}

export function recordLoginFailure(store: AuthStore, name: string, now: number): AuthStore {
  return recordGlobalFailure(recordPersonFailure(store, name, now), now);
}

export function clearPersonFailures(store: AuthStore, name: string): AuthStore {
  const key = personKey(name);
  if (!store.people[key]) return store;
  const people = { ...store.people };
  delete people[key];
  return { ...store, people };
}

export function lockoutError(): ApiErr {
  return {
    ok: false,
    status: 429,
    error: "Too many wrong PINs. Wait 15 minutes and try again.",
  };
}

export function authError(): ApiErr {
  return { ok: false, status: 401, error: "Name or PIN is wrong." };
}

export function sessionError(): ApiErr {
  return { ok: false, status: 401, error: "Please sign in again." };
}

export function randomToken(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function parseLockouts(raw: string | null | undefined): Pick<AuthStore, "people" | "global"> {
  if (!raw) return { people: {}, global: emptyGlobal() };
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { people: {}, global: emptyGlobal() };
    }
    const obj = parsed as { people?: unknown; global?: unknown };
    const people: Record<string, PersonLock> = {};
    if (obj.people && typeof obj.people === "object" && !Array.isArray(obj.people)) {
      for (const [key, value] of Object.entries(obj.people as Record<string, unknown>)) {
        if (!value || typeof value !== "object") continue;
        const rec = value as Partial<PersonLock>;
        people[key] = {
          fails: typeof rec.fails === "number" ? rec.fails : 0,
          lockedUntil: typeof rec.lockedUntil === "number" ? rec.lockedUntil : 0,
          updatedAt: typeof rec.updatedAt === "number" ? rec.updatedAt : 0,
        };
      }
    }
    const g = obj.global && typeof obj.global === "object" ? (obj.global as Partial<GlobalLock>) : {};
    return {
      people,
      global: {
        fails: typeof g.fails === "number" ? g.fails : 0,
        windowStart: typeof g.windowStart === "number" ? g.windowStart : 0,
        lockedUntil: typeof g.lockedUntil === "number" ? g.lockedUntil : 0,
      },
    };
  } catch {
    return { people: {}, global: emptyGlobal() };
  }
}

export function parseSessions(raw: string | null | undefined): Record<string, SessionRecord> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, SessionRecord> = {};
    for (const [token, value] of Object.entries(parsed as Record<string, unknown>)) {
      const session = normalizeSession(value);
      if (session) out[token] = session;
    }
    return out;
  } catch {
    return {};
  }
}
