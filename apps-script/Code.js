/* paint-tasks-app Apps Script bundle. Do not edit by hand; run npm run build:apps-script. */
"use strict";
(() => {
  // shared/types.ts
  var IGNORE_TABS = ["Summary", "How this works", "_Lists", "History"];
  var HISTORY_TAB = "History";
  var HISTORY_HEADERS = [
    "timestamp",
    "name",
    "house",
    "task",
    "field",
    "old value",
    "new value"
  ];
  var PCT_VALUES = [0, 25, 50, 75, 100];
  var NOTE_MAX_CHARS = 500;
  var PIN_LENGTH = 4;
  var NAME_MAX_CHARS = 40;
  var LOCKOUT_FAILS = 5;
  var GLOBAL_LOCKOUT_FAILS = 20;
  var LOCKOUT_MS = 15 * 60 * 1e3;
  var SESSION_IDLE_MS = 30 * 24 * 60 * 60 * 1e3;
  var SESSION_CAP = 40;
  var TIMEZONE = "America/Phoenix";
  var STALE_MESSAGE = "Sheet changed, refresh";

  // shared/auth.ts
  function emptyGlobal() {
    return { fails: 0, windowStart: 0, lockedUntil: 0 };
  }
  function parsePinsJson(raw) {
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      const out = {};
      for (const [pin, name] of Object.entries(parsed)) {
        if (typeof name === "string" && name.trim() && isPinShape(pin)) {
          out[pin] = name.trim();
        }
      }
      return out;
    } catch {
      return {};
    }
  }
  function isPinShape(pin) {
    return typeof pin === "string" && new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin);
  }
  function namesMatch(a, b) {
    return a.trim().toLowerCase() === b.trim().toLowerCase();
  }
  function personKey(name) {
    const key = name.trim().toLowerCase();
    return key || "__blank__";
  }
  function lookupPin(pins, pin, name) {
    const mapped = pins[pin];
    if (!mapped) return null;
    if (!namesMatch(mapped, name)) return null;
    return mapped;
  }
  function nameStillAllowed(pins, name) {
    return Object.values(pins).some((n) => namesMatch(n, name));
  }
  function knownPersonName(pins, name) {
    const match = Object.values(pins).find((n) => namesMatch(n, name));
    return match != null ? match : null;
  }
  function isNameTooLong(name) {
    return name.trim().length > NAME_MAX_CHARS;
  }
  function isSessionExpired(session, now) {
    const lastSeen = session.lastSeenAt || session.createdAt || 0;
    return now - lastSeen >= SESSION_IDLE_MS;
  }
  function normalizeSession(raw) {
    if (!raw || typeof raw !== "object") return null;
    const rec = raw;
    if (typeof rec.name !== "string" || !rec.name.trim()) return null;
    const createdAt = typeof rec.createdAt === "number" ? rec.createdAt : 0;
    const lastSeenAt = typeof rec.lastSeenAt === "number" ? rec.lastSeenAt : createdAt;
    return { name: rec.name, createdAt, lastSeenAt };
  }
  function pruneSessions(sessions, now) {
    const live = Object.entries(sessions).filter(([, session]) => !isSessionExpired(session, now));
    live.sort((a, b) => {
      const seen = b[1].lastSeenAt - a[1].lastSeenAt;
      if (seen !== 0) return seen;
      return b[1].createdAt - a[1].createdAt;
    });
    return Object.fromEntries(live.slice(0, SESSION_CAP));
  }
  function revokeSessionsForName(store, name) {
    const sessions = {};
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
  function isPersonLocked(store, name, now) {
    const rec = store.people[personKey(name)];
    return !!rec && rec.lockedUntil > now;
  }
  function isGloballyLocked(store, now) {
    return store.global.lockedUntil > now;
  }
  function freshGlobal(global, now) {
    if (global.lockedUntil > now) return global;
    if (!global.windowStart || now - global.windowStart >= LOCKOUT_MS) {
      return { fails: 0, windowStart: now, lockedUntil: 0 };
    }
    return { ...global, lockedUntil: 0 };
  }
  function pruneLockouts(store, now) {
    const known = new Set(Object.values(store.pins).map((name) => personKey(name)));
    const people = {};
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
  function recordPersonFailure(store, name, now) {
    var _a;
    if (!knownPersonName(store.pins, name)) return store;
    const key = personKey(name);
    const current = (_a = store.people[key]) != null ? _a : { fails: 0, lockedUntil: 0, updatedAt: 0 };
    if (current.lockedUntil > now) return store;
    const baseFails = current.lockedUntil > 0 && current.lockedUntil <= now ? 0 : current.fails;
    const fails = baseFails + 1;
    const lockedUntil = fails >= LOCKOUT_FAILS ? now + LOCKOUT_MS : 0;
    return {
      ...store,
      people: {
        ...store.people,
        [key]: { fails: lockedUntil ? 0 : fails, lockedUntil, updatedAt: now }
      }
    };
  }
  function recordGlobalFailure(store, now) {
    const global = freshGlobal(store.global, now);
    if (global.lockedUntil > now) return { ...store, global };
    const fails = global.fails + 1;
    if (fails >= GLOBAL_LOCKOUT_FAILS) {
      return {
        ...store,
        global: { fails: 0, windowStart: now, lockedUntil: now + LOCKOUT_MS }
      };
    }
    return { ...store, global: { ...global, fails } };
  }
  function recordLoginFailure(store, name, now) {
    return recordGlobalFailure(recordPersonFailure(store, name, now), now);
  }
  function clearPersonFailures(store, name) {
    const key = personKey(name);
    if (!store.people[key]) return store;
    const people = { ...store.people };
    delete people[key];
    return { ...store, people };
  }
  function lockoutError() {
    return {
      ok: false,
      status: 429,
      error: "Too many wrong PINs. Wait 15 minutes and try again."
    };
  }
  function authError() {
    return { ok: false, status: 401, error: "Name or PIN is wrong." };
  }
  function sessionError() {
    return { ok: false, status: 401, error: "Please sign in again." };
  }
  function randomToken(bytes) {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  function parseLockouts(raw) {
    if (!raw) return { people: {}, global: emptyGlobal() };
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return { people: {}, global: emptyGlobal() };
      }
      const obj = parsed;
      const people = {};
      if (obj.people && typeof obj.people === "object" && !Array.isArray(obj.people)) {
        for (const [key, value] of Object.entries(obj.people)) {
          if (!value || typeof value !== "object") continue;
          const rec = value;
          people[key] = {
            fails: typeof rec.fails === "number" ? rec.fails : 0,
            lockedUntil: typeof rec.lockedUntil === "number" ? rec.lockedUntil : 0,
            updatedAt: typeof rec.updatedAt === "number" ? rec.updatedAt : 0
          };
        }
      }
      const g = obj.global && typeof obj.global === "object" ? obj.global : {};
      return {
        people,
        global: {
          fails: typeof g.fails === "number" ? g.fails : 0,
          windowStart: typeof g.windowStart === "number" ? g.windowStart : 0,
          lockedUntil: typeof g.lockedUntil === "number" ? g.lockedUntil : 0
        }
      };
    } catch {
      return { people: {}, global: emptyGlobal() };
    }
  }
  function parseSessions(raw) {
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      const out = {};
      for (const [token, value] of Object.entries(parsed)) {
        const session = normalizeSession(value);
        if (session) out[token] = session;
      }
      return out;
    } catch {
      return {};
    }
  }

  // shared/dates.ts
  var ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
  var MDY_DATE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;
  function phoenixParts(now) {
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: TIMEZONE,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      hourCycle: "h23"
    });
    const parts = fmt.formatToParts(now);
    const get = (type) => {
      const part = parts.find((p) => p.type === type);
      return part ? Number(part.value) : 0;
    };
    return {
      y: get("year"),
      m: get("month"),
      d: get("day"),
      hh: get("hour"),
      mm: get("minute"),
      ss: get("second")
    };
  }
  function todayPhoenix(now) {
    const p = phoenixParts(now);
    return { y: p.y, m: p.m, d: p.d };
  }
  function formatMDY(ymd) {
    return `${ymd.m}/${ymd.d}/${ymd.y}`;
  }
  function formatMD(ymd) {
    return `${ymd.m}/${ymd.d}`;
  }
  function formatTimestamp(now) {
    const p = phoenixParts(now);
    const pad = (n) => String(n).padStart(2, "0");
    return `${p.y}-${pad(p.m)}-${pad(p.d)} ${pad(p.hh)}:${pad(p.mm)}:${pad(p.ss)}`;
  }
  function ymdToIso(ymd) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${ymd.y}-${pad(ymd.m)}-${pad(ymd.d)}`;
  }
  function compareYmd(a, b) {
    if (a.y !== b.y) return a.y - b.y;
    if (a.m !== b.m) return a.m - b.m;
    return a.d - b.d;
  }
  function fromDateObject(value) {
    if (Number.isNaN(value.getTime())) return null;
    return todayPhoenix(value);
  }
  function fromSerial(serial) {
    if (!Number.isFinite(serial) || serial < 1) return null;
    const utc = Date.UTC(1899, 11, 30) + Math.round(serial) * 864e5;
    const d = new Date(utc);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
  }
  function parseSheetDate(value) {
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
  function displayDate(value) {
    const ymd = parseSheetDate(value);
    if (ymd) return formatMDY(ymd);
    if (value == null) return "";
    return String(value).trim();
  }
  function isEmptyDate(value) {
    if (value == null) return true;
    if (typeof value === "string") return value.trim() === "";
    return false;
  }
  function isOverdue(deadline, pct, now) {
    if (pct != null && pct >= 100) return false;
    const due = parseSheetDate(deadline);
    if (!due) return false;
    return compareYmd(due, todayPhoenix(now)) < 0;
  }

  // shared/notes.ts
  function splitPaint(paint) {
    return paint.split("|").map((part) => part.trim()).filter((part) => part.length > 0);
  }
  function validateNoteText(text) {
    if (typeof text !== "string") return { ok: false, error: "Note text is required." };
    const trimmed = text.trim();
    if (!trimmed) return { ok: false, error: "Note text is required." };
    if (trimmed.length > NOTE_MAX_CHARS) {
      return { ok: false, error: `Notes can be at most ${NOTE_MAX_CHARS} characters.` };
    }
    return { ok: true, text: trimmed };
  }
  function formatNoteLine(now, name, text) {
    return `\u2014 ${formatMD(todayPhoenix(now))} ${name}: ${text}`;
  }
  function appendNote(existing, line) {
    const current = existing.replace(/\s+$/u, "");
    if (!current) return line;
    return `${current}
${line}`;
  }

  // shared/percent.ts
  function isPctValue(value) {
    return typeof value === "number" && PCT_VALUES.includes(value);
  }
  function parsePct(value) {
    if (value == null || value === "") return null;
    if (typeof value === "boolean") return value ? 100 : 0;
    if (typeof value === "number") {
      if (!Number.isFinite(value)) return null;
      if (value >= 0 && value <= 1) return snapPct(Math.round(value * 100));
      return snapPct(Math.round(value));
    }
    if (value instanceof Date) return null;
    const raw = String(value).trim();
    if (!raw) return null;
    const hasPercent = raw.endsWith("%");
    const n = Number(hasPercent ? raw.slice(0, -1).trim() : raw);
    if (!Number.isFinite(n)) return null;
    if (!hasPercent && n >= 0 && n <= 1) return snapPct(Math.round(n * 100));
    return snapPct(Math.round(n));
  }
  function snapPct(n) {
    if (PCT_VALUES.includes(n)) return n;
    let best = PCT_VALUES[0];
    let bestDist = Math.abs(n - best);
    for (const v of PCT_VALUES) {
      const dist = Math.abs(n - v);
      if (dist < bestDist) {
        best = v;
        bestDist = dist;
      }
    }
    return best;
  }
  function pctToSheetValue(pct) {
    return pct / 100;
  }
  function pctHistoryValue(pct) {
    return pct == null ? "" : `${pct}%`;
  }

  // shared/sheet.ts
  var HEADER_ALIASES = {
    task: ["task"],
    who: ["who"],
    pct: ["% done", "percent done", "%done"],
    paint: ["paint"],
    deadline: ["deadline"],
    added: ["added"],
    payroll: ["payroll line", "payroll"],
    doneDate: ["done date", "donedate"],
    notes: ["notes"]
  };
  function isIgnoredTab(name) {
    return IGNORE_TABS.includes(name);
  }
  function isHouseTab(name) {
    return !isIgnoredTab(name);
  }
  function readableSheetNames(names) {
    return names.filter((name) => isHouseTab(name));
  }
  function cellText(value) {
    if (value == null) return "";
    if (value instanceof Date) return displayDate(value);
    return String(value).trim();
  }
  function findHeaderRow(values) {
    var _a;
    for (let r = 0; r < values.length; r++) {
      const row = (_a = values[r]) != null ? _a : [];
      if (cellText(row[0]).toLowerCase() === "task") return r;
    }
    return -1;
  }
  function mapColumns(headerRow) {
    const found = {};
    for (let c = 0; c < headerRow.length; c++) {
      const label = cellText(headerRow[c]).toLowerCase();
      Object.keys(HEADER_ALIASES).forEach((key) => {
        if (found[key] != null) return;
        if (HEADER_ALIASES[key].includes(label)) found[key] = c;
      });
    }
    const required = [
      "task",
      "who",
      "pct",
      "paint",
      "deadline",
      "added",
      "payroll",
      "doneDate",
      "notes"
    ];
    for (const key of required) {
      if (found[key] == null) return null;
    }
    return found;
  }
  function parseHouseSheet(values, now) {
    var _a, _b;
    const headerIdx = findHeaderRow(values);
    if (headerIdx < 0) return null;
    const columns = mapColumns((_a = values[headerIdx]) != null ? _a : []);
    if (!columns) return null;
    const tasks = [];
    for (let r = headerIdx + 1; r < values.length; r++) {
      const row = (_b = values[r]) != null ? _b : [];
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
        overdue: isOverdue(deadlineRaw, pct, now)
      });
    }
    return { headerRow: headerIdx + 1, columns, tasks };
  }
  function sortTasks(tasks) {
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
  function toHouseRecord(name, parsed) {
    const tasks = sortTasks(parsed.tasks);
    const done = tasks.filter((t) => t.done).length;
    return {
      name,
      open: tasks.length - done,
      done,
      tasks
    };
  }
  function listHouses(sheets, now) {
    const houses = [];
    for (const sheet of sheets) {
      if (!isHouseTab(sheet.name)) continue;
      const parsed = parseHouseSheet(sheet.values, now);
      if (!parsed) continue;
      houses.push(toHouseRecord(sheet.name, parsed));
    }
    return houses;
  }
  function historyHeaderRow() {
    return [...HISTORY_HEADERS];
  }

  // shared/handlers.ts
  function ok(data) {
    return { ok: true, status: 200, data };
  }
  function err(status, error) {
    return { ok: false, status, error };
  }
  function asString(value) {
    return typeof value === "string" ? value : "";
  }
  function requireSession(runtime2, body) {
    const token = asString(body.token);
    if (!token) return sessionError();
    return runtime2.withLock(() => {
      const store = runtime2.loadAuth();
      const now = runtime2.clock.now().getTime();
      const session = store.sessions[token];
      if (!session || isSessionExpired(session, now) || !nameStillAllowed(store.pins, session.name)) {
        if (session) {
          const sessions2 = { ...store.sessions };
          delete sessions2[token];
          runtime2.saveAuth({ ...store, sessions: pruneSessions(sessions2, now) });
        }
        return sessionError();
      }
      const sessions = pruneSessions(
        {
          ...store.sessions,
          [token]: { ...session, lastSeenAt: now }
        },
        now
      );
      const next = { ...store, sessions };
      runtime2.saveAuth(next);
      return ok({ name: session.name, store: next });
    });
  }
  function seenPct(value) {
    if (value === void 0) return void 0;
    if (value == null || value === "") return null;
    const n = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(n)) return void 0;
    return n;
  }
  function findHouse(runtime2, house, now) {
    if (!house || !isHouseTab(house) || !runtime2.hasSheet(house)) return null;
    const values = runtime2.getSheetValues(house);
    const parsed = parseHouseSheet(values, now);
    if (!parsed) return null;
    return { values, parsed };
  }
  function readTaskAt(runtime2, house, row, now) {
    const found = findHouse(runtime2, house, now);
    if (!found) return null;
    const task = found.parsed.tasks.find((t) => t.row === row);
    if (!task) return null;
    return { task, columns: found.parsed.columns };
  }
  function stale() {
    return err(409, STALE_MESSAGE);
  }
  function writeHistory(runtime2, name, house, task, field, oldValue, newValue) {
    runtime2.ensureHistory();
    runtime2.appendRow(HISTORY_TAB, [
      formatTimestamp(runtime2.clock.now()),
      name,
      house,
      task,
      field,
      oldValue,
      newValue
    ]);
  }
  function refreshedTask(runtime2, house, row) {
    var _a;
    const found = findHouse(runtime2, house, runtime2.clock.now());
    if (!found) return null;
    const record = toHouseRecord(house, found.parsed);
    return (_a = record.tasks.find((t) => t.row === row)) != null ? _a : null;
  }
  function storageError() {
    return err(503, "Could not sign in. Try again.");
  }
  function handleLogin(runtime2, body) {
    try {
      return runtime2.withLock(() => {
        const name = asString(body.name).trim();
        const pin = asString(body.pin).trim();
        const now = runtime2.clock.now().getTime();
        let store = runtime2.loadAuth();
        store = pruneLockouts({ ...store, sessions: pruneSessions(store.sessions, now) }, now);
        if (isNameTooLong(name)) {
          store = recordGlobalFailure(store, now);
          runtime2.saveAuth(store);
          if (isGloballyLocked(store, now)) return lockoutError();
          return err(400, "Name is too long.");
        }
        const known = knownPersonName(store.pins, name);
        if (isGloballyLocked(store, now) || known && isPersonLocked(store, name, now)) {
          runtime2.saveAuth(store);
          return lockoutError();
        }
        if (!name || !isPinShape(pin) || !lookupPin(store.pins, pin, name)) {
          store = known ? recordLoginFailure(store, name, now) : recordGlobalFailure(store, now);
          runtime2.saveAuth(store);
          if (isGloballyLocked(store, now) || known && isPersonLocked(store, name, now)) {
            return lockoutError();
          }
          return authError();
        }
        const mapped = lookupPin(store.pins, pin, name);
        if (!mapped) return authError();
        store = clearPersonFailures(store, mapped);
        const token = randomToken(runtime2.randomBytes(24));
        const session = { name: mapped, createdAt: now, lastSeenAt: now };
        store = {
          ...store,
          sessions: pruneSessions({ ...store.sessions, [token]: session }, now)
        };
        runtime2.saveAuth(store);
        return ok({ token, name: mapped });
      });
    } catch {
      return storageError();
    }
  }
  function handleWhoami(runtime2, body) {
    const session = requireSession(runtime2, body);
    if (!session.ok) return session;
    return ok({ name: session.data.name });
  }
  function handleList(runtime2, body) {
    const session = requireSession(runtime2, body);
    if (!session.ok) return session;
    const houses = listHouses(runtime2.loadSheets(), runtime2.clock.now());
    return ok({ houses });
  }
  function handleSetPct(runtime2, body) {
    const session = requireSession(runtime2, body);
    if (!session.ok) return session;
    const house = asString(body.house);
    const taskName = asString(body.task);
    const row = typeof body.row === "number" ? body.row : Number(body.row);
    const pct = typeof body.pct === "number" ? body.pct : Number(body.pct);
    if (!house || !taskName || !Number.isInteger(row) || row < 1) {
      return err(400, "Missing task.");
    }
    if (!isPctValue(pct)) return err(400, "Pick 0, 25, 50, 75, or 100.");
    return runtime2.withLock(() => {
      var _a;
      const now = runtime2.clock.now();
      const current = readTaskAt(runtime2, house, row, now);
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
      const values = runtime2.getSheetValues(house);
      const doneRaw = (_a = values[row - 1]) == null ? void 0 : _a[doneCol];
      runtime2.setCell(house, row, pctCol, pctToSheetValue(pct));
      writeHistory(
        runtime2,
        session.data.name,
        house,
        current.task.task,
        "% done",
        pctHistoryValue(oldPct),
        pctHistoryValue(pct)
      );
      if (pct === 100 && isEmptyDate(doneRaw)) {
        const newDone = formatMDY(todayPhoenix(now));
        runtime2.setCell(house, row, doneCol, newDone);
        writeHistory(runtime2, session.data.name, house, current.task.task, "Done date", oldDone, newDone);
      } else if (pct < 100 && !isEmptyDate(doneRaw)) {
        runtime2.setCell(house, row, doneCol, "");
        writeHistory(runtime2, session.data.name, house, current.task.task, "Done date", oldDone, "");
      }
      const task = refreshedTask(runtime2, house, row);
      if (!task) return stale();
      return ok({ task });
    });
  }
  function handleAddNote(runtime2, body) {
    const session = requireSession(runtime2, body);
    if (!session.ok) return session;
    const house = asString(body.house);
    const taskName = asString(body.task);
    const row = typeof body.row === "number" ? body.row : Number(body.row);
    if (!house || !taskName || !Number.isInteger(row) || row < 1) {
      return err(400, "Missing task.");
    }
    const note = validateNoteText(body.text);
    if (!note.ok) return err(400, note.error);
    return runtime2.withLock(() => {
      const now = runtime2.clock.now();
      const current = readTaskAt(runtime2, house, row, now);
      if (!current) return stale();
      if (current.task.task !== taskName) return stale();
      const oldNotes = current.task.notes;
      const line = formatNoteLine(now, session.data.name, note.text);
      const newNotes = appendNote(oldNotes, line);
      runtime2.setCell(house, row, current.columns.notes, newNotes);
      writeHistory(runtime2, session.data.name, house, current.task.task, "Notes", oldNotes, newNotes);
      const task = refreshedTask(runtime2, house, row);
      if (!task) return stale();
      return ok({ task });
    });
  }
  function handleRequest(runtime2, body) {
    const action = asString(body.action);
    switch (action) {
      case "login":
        return handleLogin(runtime2, body);
      case "whoami":
        return handleWhoami(runtime2, body);
      case "list":
        return handleList(runtime2, body);
      case "setPct":
        return handleSetPct(runtime2, body);
      case "addNote":
        return handleAddNote(runtime2, body);
      default:
        return err(400, "Unknown action.");
    }
  }
  function authFromProperties(pinsJson, sessionsJson, lockoutsJson) {
    const lockouts = parseLockouts(lockoutsJson);
    return {
      pins: parsePinsJson(pinsJson),
      sessions: parseSessions(sessionsJson),
      people: lockouts.people,
      global: lockouts.global
    };
  }

  // apps-script/src/main.ts
  var PINS_KEY = "PINS";
  var SESSIONS_KEY = "SESSIONS";
  var LOCKOUTS_KEY = "LOCKOUTS";
  function props() {
    return PropertiesService.getScriptProperties();
  }
  function jsonOut(payload) {
    return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
      ContentService.MimeType.JSON
    );
  }
  function spreadsheet() {
    return SpreadsheetApp.getActiveSpreadsheet();
  }
  function sheetByName(name) {
    return spreadsheet().getSheetByName(name);
  }
  function readValues(name) {
    if (!isHouseTab(name)) return [];
    const sheet = sheetByName(name);
    if (!sheet) return [];
    const range = sheet.getDataRange();
    return range.getValues();
  }
  function loadAuth() {
    const p = props();
    const pins = p.getProperty(PINS_KEY);
    const sessions = p.getProperty(SESSIONS_KEY);
    const lockouts = p.getProperty(LOCKOUTS_KEY);
    return authFromProperties(pins, sessions, lockouts);
  }
  function saveAuth(store) {
    const sessions = pruneSessions(store.sessions, Date.now());
    const p = props();
    p.setProperty(SESSIONS_KEY, JSON.stringify(sessions));
    p.setProperty(LOCKOUTS_KEY, JSON.stringify({ people: store.people, global: store.global }));
  }
  function withDocumentLock(fn) {
    const lock = LockService.getDocumentLock();
    lock.waitLock(2e4);
    try {
      return fn();
    } finally {
      lock.releaseLock();
    }
  }
  function randomBytesFromUuids(length) {
    const out = new Uint8Array(length);
    let filled = 0;
    let round = 0;
    while (filled < length) {
      const material = `${Utilities.getUuid()}:${Utilities.getUuid()}:${Utilities.getUuid()}:${round}`;
      const digest = Utilities.computeDigest(
        Utilities.DigestAlgorithm.SHA_256,
        material,
        Utilities.Charset.UTF_8
      );
      for (let i = 0; i < digest.length && filled < length; i++) {
        out[filled] = digest[i] & 255;
        filled += 1;
      }
      round += 1;
    }
    return out;
  }
  function runtime() {
    return {
      clock: { now: () => /* @__PURE__ */ new Date() },
      randomBytes(length) {
        return randomBytesFromUuids(length);
      },
      loadAuth,
      saveAuth,
      loadSheets() {
        const sheets = spreadsheet().getSheets();
        const names = readableSheetNames(sheets.map((sheet) => sheet.getName()));
        return names.map((name) => ({
          name,
          values: readValues(name)
        }));
      },
      getSheetValues(name) {
        return readValues(name);
      },
      hasSheet(name) {
        return isHouseTab(name) && sheetByName(name) != null;
      },
      setCell(sheetName, row, col, value) {
        if (!isHouseTab(sheetName)) throw new Error("Refusing to write a protected tab");
        const sheet = sheetByName(sheetName);
        if (!sheet) throw new Error("Missing sheet");
        sheet.getRange(row, col + 1).setValue(value);
      },
      appendRow(sheetName, values) {
        if (sheetName !== HISTORY_TAB) throw new Error("Refusing to append outside History");
        const sheet = sheetByName(sheetName);
        if (!sheet) throw new Error("Missing sheet");
        sheet.appendRow(values);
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
      withLock(fn) {
        return withDocumentLock(fn);
      }
    };
  }
  function parseBody(e) {
    var _a;
    const raw = ((_a = e == null ? void 0 : e.postData) == null ? void 0 : _a.contents) || "{}";
    try {
      return JSON.parse(raw);
    } catch {
      return {};
    }
  }
  function doPost(e) {
    try {
      const result = handleRequest(runtime(), parseBody(e));
      return jsonOut(result);
    } catch (err2) {
      const message = err2 instanceof Error ? err2.message : "Server error";
      return jsonOut({ ok: false, status: 500, error: message });
    }
  }
  function doGet() {
    return jsonOut({ ok: true, status: 200, data: { service: "paint-tasks-app" } });
  }
  function revokeSessionsFor(name) {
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
  var globalScope = globalThis;
  globalScope.doPost = doPost;
  globalScope.doGet = doGet;
  globalScope.revokeSessionsFor = revokeSessionsFor;
})();
function doPost(e){return globalThis.doPost(e);} function doGet(e){return globalThis.doGet(e);} function revokeSessionsFor(name){return globalThis.revokeSessionsFor(name);}
