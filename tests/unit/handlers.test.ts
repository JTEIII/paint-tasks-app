import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { handleRequest } from "../../shared/handlers.ts";
import { revokeSessionsForName } from "../../shared/auth.ts";
import { HISTORY_TAB, LOCKOUT_MS, NAME_MAX_CHARS, SESSION_IDLE_MS } from "../../shared/types.ts";
import {
  FIXTURE_NOW,
  PAINTER_A_PIN,
  PAINTER_B_PIN,
  loginAs,
  makeRuntime,
} from "./helpers.ts";

async function signedIn() {
  const runtime = makeRuntime();
  const login = await loginAs(runtime, "Painter A", PAINTER_A_PIN);
  expect(login.ok).toBe(true);
  if (!login.ok) throw new Error("login failed");
  const data = login.data as { token: string };
  return { runtime, token: data.token };
}

function badPin(pin: string): string {
  return pin.replace(/.$/, (d) => String((Number(d) + 1) % 10));
}

function failLogin(runtime: ReturnType<typeof makeRuntime>, name: string, deviceId: string) {
  return handleRequest(runtime, {
    action: "login",
    name,
    pin: badPin(PAINTER_A_PIN),
    deviceId,
  });
}

describe("auth", () => {
  it("locks one person after 5 bad PINs across two devices", () => {
    const runtime = makeRuntime();
    for (let i = 0; i < 3; i++) {
      const result = failLogin(runtime, "Painter A", "phone-a");
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.status).toBe(401);
    }
    for (let i = 0; i < 1; i++) {
      const result = failLogin(runtime, "Painter A", "phone-b");
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.status).toBe(401);
    }
    const locked = failLogin(runtime, "Painter A", "phone-b");
    expect(locked.ok).toBe(false);
    if (!locked.ok) {
      expect(locked.status).toBe(429);
      expect(locked.error).toMatch(/15 minutes/);
    }
    const otherDevice = handleRequest(runtime, {
      action: "login",
      name: "Painter A",
      pin: PAINTER_A_PIN,
      deviceId: "phone-c",
    });
    expect(otherDevice.ok).toBe(false);
    if (!otherDevice.ok) expect(otherDevice.status).toBe(429);
    const otherPerson = handleRequest(runtime, {
      action: "login",
      name: "Painter B",
      pin: PAINTER_B_PIN,
      deviceId: "phone-b",
    });
    expect(otherPerson.ok).toBe(true);
  });

  it("locks every login after 20 bad PINs in 15 minutes", () => {
    const runtime = makeRuntime();
    for (let i = 0; i < 19; i++) {
      const result = failLogin(runtime, `Guest ${i}`, `phone-${i}`);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.status).toBe(401);
    }
    const locked = failLogin(runtime, "Guest 19", "phone-19");
    expect(locked.ok).toBe(false);
    if (!locked.ok) expect(locked.status).toBe(429);
    const blocked = handleRequest(runtime, {
      action: "login",
      name: "Painter A",
      pin: PAINTER_A_PIN,
      deviceId: "phone-ok",
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.status).toBe(429);
  });

  it("unknown and long names create no person keys and still trip the global cap", () => {
    const runtime = makeRuntime();
    const longName = "L".repeat(NAME_MAX_CHARS + 1);
    for (let i = 0; i < 10; i++) {
      const unknown = failLogin(runtime, `Nobody ${i}`, `phone-u-${i}`);
      expect(unknown.ok).toBe(false);
      const tooLong = handleRequest(runtime, {
        action: "login",
        name: `${longName}${i}`,
        pin: badPin(PAINTER_A_PIN),
      });
      expect(tooLong.ok).toBe(false);
    }
    expect(Object.keys(runtime.auth.people)).toEqual([]);
    expect(runtime.auth.global.lockedUntil).toBeGreaterThan(FIXTURE_NOW.getTime());
    const blocked = handleRequest(runtime, {
      action: "login",
      name: "Painter A",
      pin: PAINTER_A_PIN,
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.status).toBe(429);
  });

  it("refuses login when storage write fails", () => {
    const runtime = makeRuntime();
    runtime.saveAuth = () => {
      throw new Error("storage write failed");
    };
    const result = handleRequest(runtime, {
      action: "login",
      name: "Painter A",
      pin: PAINTER_A_PIN,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(503);
      expect(result.error).toMatch(/sign in/i);
    }
    expect(Object.keys(runtime.auth.sessions)).toEqual([]);
  });

  it("prunes expired failure and lockout entries on login", () => {
    const runtime = makeRuntime();
    const now = FIXTURE_NOW.getTime();
    runtime.auth.people["painter a"] = {
      fails: 3,
      lockedUntil: 0,
      updatedAt: now - LOCKOUT_MS - 1,
    };
    runtime.auth.people["painter b"] = {
      fails: 0,
      lockedUntil: now - 1,
      updatedAt: now - LOCKOUT_MS,
    };
    runtime.auth.people["nobody"] = {
      fails: 4,
      lockedUntil: now + LOCKOUT_MS,
      updatedAt: now,
    };
    runtime.auth.global = {
      fails: 7,
      windowStart: now - LOCKOUT_MS - 1,
      lockedUntil: 0,
    };
    const result = handleRequest(runtime, {
      action: "login",
      name: "Painter A",
      pin: PAINTER_A_PIN,
    });
    expect(result.ok).toBe(true);
    expect(runtime.auth.people["painter a"]).toBeUndefined();
    expect(runtime.auth.people["painter b"]).toBeUndefined();
    expect(runtime.auth.people["nobody"]).toBeUndefined();
    expect(runtime.auth.global.fails).toBe(0);
    expect(runtime.auth.global.lockedUntil).toBe(0);
  });

  it("takes the write lock for login", () => {
    const runtime = makeRuntime();
    const before = runtime.lockCount;
    handleRequest(runtime, {
      action: "login",
      name: "Painter A",
      pin: PAINTER_A_PIN,
      deviceId: "device-1",
    });
    expect(runtime.lockCount).toBeGreaterThan(before);
  });

  it("expires a session after 30 idle days and slides on use", async () => {
    const { runtime, token } = await signedIn();
    runtime.setNow(new Date(FIXTURE_NOW.getTime() + SESSION_IDLE_MS - 1000));
    const stillOk = handleRequest(runtime, { action: "whoami", token });
    expect(stillOk.ok).toBe(true);
    runtime.setNow(new Date(FIXTURE_NOW.getTime() + SESSION_IDLE_MS - 1000 + SESSION_IDLE_MS - 1000));
    const slid = handleRequest(runtime, { action: "whoami", token });
    expect(slid.ok).toBe(true);
    runtime.setNow(new Date(runtime.clock.now().getTime() + SESSION_IDLE_MS));
    const expired = handleRequest(runtime, { action: "whoami", token });
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.status).toBe(401);
    expect(runtime.auth.sessions[token]).toBeUndefined();
  });

  it("revokes every session for one person", async () => {
    const runtime = makeRuntime();
    const a1 = handleRequest(runtime, {
      action: "login",
      name: "Painter A",
      pin: PAINTER_A_PIN,
    });
    const a2 = handleRequest(runtime, {
      action: "login",
      name: "Painter A",
      pin: PAINTER_A_PIN,
    });
    const b1 = handleRequest(runtime, {
      action: "login",
      name: "Painter B",
      pin: PAINTER_B_PIN,
    });
    expect(a1.ok && a2.ok && b1.ok).toBe(true);
    if (!a1.ok || !a2.ok || !b1.ok) return;
    const revoked = revokeSessionsForName(runtime.auth, "Painter A");
    runtime.saveAuth(revoked.store);
    expect(revoked.removed).toBe(2);
    const aToken = (a1.data as { token: string }).token;
    const bToken = (b1.data as { token: string }).token;
    const aMe = handleRequest(runtime, { action: "whoami", token: aToken });
    const bMe = handleRequest(runtime, { action: "whoami", token: bToken });
    expect(aMe.ok).toBe(false);
    expect(bMe.ok).toBe(true);
  });

  it("builds Apps Script tokens from UUIDs, not Math.random", () => {
    const src = readFileSync(new URL("../../apps-script/src/main.ts", import.meta.url), "utf8");
    expect(src).toContain("Utilities.getUuid");
    expect(src).toContain("computeDigest");
    expect(src).not.toContain("Math.random");
  });

  it("returns the signed-in name from whoami", async () => {
    const { runtime, token } = await signedIn();
    const me = handleRequest(runtime, { action: "whoami", token, deviceId: "device-1" });
    expect(me.ok).toBe(true);
    if (me.ok) expect(me.data).toEqual({ name: "Painter A" });
  });
});

describe("writes", () => {
  it("lists houses after login", async () => {
    const { runtime, token } = await signedIn();
    const list = handleRequest(runtime, { action: "list", token, deviceId: "device-1" });
    expect(list.ok).toBe(true);
    if (list.ok) {
      const data = list.data as { houses: { name: string }[] };
      expect(data.houses.map((h) => h.name)).toContain("Example Ave");
    }
  });

  it("sets percent, fills done date at 100, and writes only allowed cells", async () => {
    const { runtime, token } = await signedIn();
    runtime.workbook.writes = [];
    const result = handleRequest(runtime, {
      action: "setPct",
      token,
      deviceId: "device-1",
      house: "Example Ave",
      row: 3,
      task: "Living room walls",
      currentPct: 50,
      pct: 100,
    });
    expect(result.ok).toBe(true);
    expect(runtime.workbook.getCell("Example Ave", 3, 2)).toBe(1);
    expect(runtime.workbook.getCell("Example Ave", 3, 7)).toBe("9/30/2026");
    const houseWrites = runtime.workbook.writes.filter((w) => w.sheet === "Example Ave" && w.kind === "set");
    expect(houseWrites.every((w) => w.col === 2 || w.col === 7)).toBe(true);
    expect(runtime.workbook.writes.some((w) => w.sheet === "Summary")).toBe(false);
    expect(runtime.workbook.writes.some((w) => w.sheet === HISTORY_TAB && w.kind === "append")).toBe(true);
  });

  it("keeps a blank percent blank until someone sets one", async () => {
    const { runtime, token } = await signedIn();
    runtime.workbook.setCell("Example Ave", 4, 2, "");
    const list = handleRequest(runtime, { action: "list", token });
    expect(list.ok).toBe(true);
    if (!list.ok) return;
    const houses = (list.data as { houses: { name: string; tasks: { task: string; pct: number | null }[] }[] }).houses;
    const hall = houses.find((h) => h.name === "Example Ave")?.tasks.find((t) => t.task === "Hall bath");
    expect(hall?.pct).toBeNull();
    const set = handleRequest(runtime, {
      action: "setPct",
      token,
      house: "Example Ave",
      row: 4,
      task: "Hall bath",
      currentPct: null,
      pct: 25,
    });
    expect(set.ok).toBe(true);
    expect(runtime.workbook.getCell("Example Ave", 4, 2)).toBe(0.25);
  });

  it("clears a leftover done date when percent is set below 100", async () => {
    const { runtime, token } = await signedIn();
    runtime.workbook.setCell("Example Ave", 3, 7, "9/20/2026");
    const result = handleRequest(runtime, {
      action: "setPct",
      token,
      house: "Example Ave",
      row: 3,
      task: "Living room walls",
      currentPct: 50,
      pct: 25,
    });
    expect(result.ok).toBe(true);
    expect(runtime.workbook.getCell("Example Ave", 3, 2)).toBe(0.25);
    expect(runtime.workbook.getCell("Example Ave", 3, 7)).toBe("");
  });

  it("clears done date when leaving 100%", async () => {
    const { runtime, token } = await signedIn();
    const result = handleRequest(runtime, {
      action: "setPct",
      token,
      deviceId: "device-1",
      house: "Example Ave",
      row: 6,
      task: "Garage ceiling",
      currentPct: 100,
      pct: 75,
    });
    expect(result.ok).toBe(true);
    expect(runtime.workbook.getCell("Example Ave", 6, 2)).toBe(0.75);
    expect(runtime.workbook.getCell("Example Ave", 6, 7)).toBe("");
  });

  it("refuses a stale task name with 409", async () => {
    const { runtime, token } = await signedIn();
    runtime.workbook.setCell("Example Ave", 3, 0, "Living room walls moved");
    const result = handleRequest(runtime, {
      action: "setPct",
      token,
      deviceId: "device-1",
      house: "Example Ave",
      row: 3,
      task: "Living room walls",
      currentPct: 50,
      pct: 75,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(409);
      expect(result.error).toBe("Sheet changed, refresh");
    }
  });

  it("rejects a percent that is not one of the five values", async () => {
    const { runtime, token } = await signedIn();
    const result = handleRequest(runtime, {
      action: "setPct",
      token,
      deviceId: "device-1",
      house: "Example Ave",
      row: 3,
      task: "Living room walls",
      currentPct: 50,
      pct: 10,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(400);
  });

  it("appends a note without changing earlier note text", async () => {
    const { runtime, token } = await signedIn();
    const result = handleRequest(runtime, {
      action: "addNote",
      token,
      deviceId: "device-1",
      house: "Example Ave",
      row: 3,
      task: "Living room walls",
      text: "Need more tape",
    });
    expect(result.ok).toBe(true);
    expect(runtime.workbook.getCell("Example Ave", 3, 8)).toBe(
      "Primer done\n— 9/30 Painter A: Need more tape",
    );
    const noteWrites = runtime.workbook.writes.filter((w) => w.sheet === "Example Ave" && w.kind === "set");
    expect(noteWrites.every((w) => w.col === 8)).toBe(true);
  });

  it("creates History when missing and never writes Summary", async () => {
    const runtime = makeRuntime();
    runtime.workbook.sheets.delete("History");
    const login = handleRequest(runtime, {
      action: "login",
      name: "Painter A",
      pin: PAINTER_A_PIN,
      deviceId: "device-1",
    });
    expect(login.ok).toBe(true);
    if (!login.ok) return;
    const data = login.data as { token: string };
    handleRequest(runtime, {
      action: "addNote",
      token: data.token,
      deviceId: "device-1",
      house: "Example Ave",
      row: 4,
      task: "Hall bath",
      text: "Started",
    });
    expect(runtime.workbook.hasSheet("History")).toBe(true);
    expect(runtime.workbook.getCell("History", 1, 0)).toBe("timestamp");
    expect(runtime.workbook.getValues("Summary")[1]?.[0]).toBe("Example Ave");
  });

  it("does not fill done date when it is already set", async () => {
    const { runtime, token } = await signedIn();
    runtime.workbook.setCell("Example Ave", 3, 7, "9/20/2026");
    handleRequest(runtime, {
      action: "setPct",
      token,
      deviceId: "device-1",
      house: "Example Ave",
      row: 3,
      task: "Living room walls",
      currentPct: 50,
      pct: 100,
    });
    expect(runtime.workbook.getCell("Example Ave", 3, 7)).toBe("9/20/2026");
  });
});

describe("clock", () => {
  it("uses America/Phoenix for today", async () => {
    const runtime = makeRuntime(new Date("2026-10-01T06:30:00Z"));
    const login = handleRequest(runtime, {
      action: "login",
      name: "Painter A",
      pin: PAINTER_A_PIN,
      deviceId: "device-1",
    });
    if (!login.ok) throw new Error("login");
    const data = login.data as { token: string };
    handleRequest(runtime, {
      action: "setPct",
      token: data.token,
      deviceId: "device-1",
      house: "Example Ave",
      row: 4,
      task: "Hall bath",
      currentPct: 0,
      pct: 100,
    });
    expect(runtime.workbook.getCell("Example Ave", 4, 7)).toBe("9/30/2026");
    expect(FIXTURE_NOW.toISOString()).toContain("2026-09-30");
  });
});
