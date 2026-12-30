import "./styles.css";
import {
  ApiError,
  addNote,
  hasApiUrl,
  listHouses,
  login,
  setPct,
  whoami,
} from "./api.ts";
import { clearSession, getStoredName, getToken, saveSession } from "./session.ts";
import type { HouseRecord, TaskRecord } from "../shared/types.ts";
import { NOTE_MAX_CHARS, PCT_VALUES } from "../shared/types.ts";
import { sortTasks } from "../shared/sheet.ts";
import { formatPctLabel } from "../shared/percent.ts";

type Screen = "boot" | "pin" | "home" | "house";

interface State {
  screen: Screen;
  name: string;
  pin: string;
  houses: HouseRecord[];
  houseName: string | null;
  task: TaskRecord | null;
  noteOpen: boolean;
  doneOpen: boolean;
  busy: boolean;
  banner: string;
  stale: boolean;
  error: string;
}

const state: State = {
  screen: "boot",
  name: "",
  pin: "",
  houses: [],
  houseName: null,
  task: null,
  noteOpen: false,
  doneOpen: false,
  busy: false,
  banner: "",
  stale: false,
  error: "",
};

const rootEl = document.querySelector<HTMLDivElement>("#app");
if (!rootEl) throw new Error("Missing app root");
const root: HTMLDivElement = rootEl;

function currentHouse(): HouseRecord | undefined {
  return state.houses.find((h) => h.name === state.houseName);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function recount(house: HouseRecord): void {
  house.tasks = sortTasks(house.tasks);
  house.done = house.tasks.filter((t) => t.done).length;
  house.open = house.tasks.length - house.done;
}

function showError(err: unknown): void {
  if (err instanceof ApiError) {
    if (err.status === 401) {
      clearSession();
      state.screen = "pin";
      state.pin = "";
      state.error = err.message;
      state.banner = "";
      state.stale = false;
      render();
      return;
    }
    if (err.status === 409) {
      state.stale = true;
      state.banner = err.message;
      state.task = null;
      state.noteOpen = false;
      render();
      return;
    }
    state.banner = err.message;
    render();
    return;
  }
  state.banner = "Something went wrong.";
  render();
}

async function refresh(): Promise<void> {
  if (!getToken()) {
    state.screen = "pin";
    render();
    return;
  }
  state.busy = true;
  render();
  try {
    const me = await whoami();
    state.name = me.name;
    const data = await listHouses();
    state.houses = data.houses;
    state.banner = "";
    state.stale = false;
    state.error = "";
    if (state.houseName && !state.houses.some((h) => h.name === state.houseName)) {
      state.houseName = null;
      state.screen = "home";
    } else if (state.houseName) {
      state.screen = "house";
    } else {
      state.screen = "home";
    }
    if (state.task) {
      const house = currentHouse();
      state.task = house?.tasks.find((t) => t.row === state.task?.row) ?? null;
    }
  } catch (err) {
    showError(err);
  } finally {
    state.busy = false;
    render();
  }
}

async function boot(): Promise<void> {
  if (!hasApiUrl()) {
    state.screen = "pin";
    state.error = "This copy of the app is not connected yet.";
    render();
    return;
  }
  if (!getToken()) {
    state.screen = "pin";
    state.name = getStoredName() || "";
    render();
    return;
  }
  await refresh();
}

function header(title: string, back = false): string {
  return `
    <div class="top">
      <div>
        ${back ? `<button class="ghost" data-action="back" type="button">Houses</button>` : ""}
        <h1 class="brand">${escapeHtml(title)}</h1>
        <p class="who">Signed in as ${escapeHtml(state.name || "crew")}</p>
      </div>
      <div class="row-actions">
        <button class="plain" data-action="refresh" type="button" ${state.busy ? "disabled" : ""}>Refresh</button>
      </div>
    </div>
  `;
}

function bannerHtml(): string {
  if (!state.banner) return "";
  const refreshBtn = state.stale
    ? `<button data-action="refresh" type="button">Refresh</button>`
    : "";
  return `<div class="banner" role="alert">${escapeHtml(state.banner)}${refreshBtn}</div>`;
}

function renderPin(): string {
  const dots = [0, 1, 2, 3]
    .map((i) => `<span class="${state.pin.length > i ? "on" : ""}"></span>`)
    .join("");
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "go"];
  const pad = keys
    .map((key) => {
      if (key === "clear") return `<button class="plain" data-pin="clear" type="button">Clear</button>`;
      if (key === "go") return `<button data-action="login" type="button" ${state.busy ? "disabled" : ""}>Go</button>`;
      return `<button class="plain" data-pin="${key}" type="button">${key}</button>`;
    })
    .join("");
  return `
    <h1 class="brand">Paint Tasks</h1>
    <p class="muted">Sign in with your name and PIN.</p>
    ${state.error ? `<div class="banner" role="alert">${escapeHtml(state.error)}</div>` : ""}
    <label for="name">Name</label>
    <input id="name" name="name" autocomplete="name" value="${escapeHtml(state.name)}" />
    <div class="pin-dots" aria-label="PIN length ${state.pin.length}">${dots}</div>
    <div class="pin-pad">${pad}</div>
  `;
}

function renderHome(): string {
  const cards = state.houses
    .map(
      (house) => `
      <button class="house-card" data-house="${escapeHtml(house.name)}" type="button">
        <h2>${escapeHtml(house.name)}</h2>
        <div class="counts"><span>Open ${house.open}</span><span>Done ${house.done}</span></div>
      </button>`,
    )
    .join("");
  return `
    ${header("Paint Tasks")}
    <div class="pull" id="pull" hidden></div>
    ${bannerHtml()}
    <div class="house-list">${cards || `<p class="muted">No houses yet.</p>`}</div>
  `;
}

function taskCard(task: TaskRecord): string {
  const paint = task.paintLines.map((line) => `<li>${escapeHtml(line)}</li>`).join("");
  const deadline = task.deadline
    ? `<p class="deadline ${task.overdue ? "overdue" : ""}">Deadline ${escapeHtml(task.deadline)}</p>`
    : "";
  const notes = task.notes ? `<p class="notes">${escapeHtml(task.notes)}</p>` : "";
  return `
    <button class="task-card ${task.done ? "done" : ""}" data-row="${task.row}" type="button">
      <div class="task-meta">
        <h2>${escapeHtml(task.task)}</h2>
        <div class="pct">${formatPctLabel(task.pct)}</div>
      </div>
      <div class="muted">${escapeHtml(task.who || "Unassigned")}</div>
      ${paint ? `<ul class="paint">${paint}</ul>` : ""}
      ${deadline}
      ${notes}
    </button>
  `;
}

function renderHouse(): string {
  const house = currentHouse();
  if (!house) return renderHome();
  const open = house.tasks.filter((t) => !t.done);
  const done = house.tasks.filter((t) => t.done);
  const doneBlock = done.length
    ? `<button class="plain done-toggle" data-action="toggle-done" type="button">${state.doneOpen ? "Hide" : "Show"} done (${done.length})</button>
       ${state.doneOpen ? `<div class="task-list">${done.map(taskCard).join("")}</div>` : ""}`
    : "";
  return `
    ${header(house.name, true)}
    <div class="pull" id="pull" hidden></div>
    ${bannerHtml()}
    <div class="task-list">${open.map(taskCard).join("") || `<p class="muted">No open tasks.</p>`}</div>
    ${doneBlock}
    ${state.task ? renderTaskSheet(state.task) : ""}
  `;
}

function renderTaskSheet(task: TaskRecord): string {
  const buttons = PCT_VALUES.map(
    (pct) =>
      `<button class="${task.pct === pct ? "current" : ""}" data-pct="${pct}" type="button" ${state.busy ? "disabled" : ""}>${pct}%</button>`,
  ).join("");
  const noteForm = state.noteOpen
    ? `<label for="note">Add a note</label>
       <textarea id="note" maxlength="${NOTE_MAX_CHARS}" placeholder="What changed?"></textarea>
       <button data-action="save-note" type="button" ${state.busy ? "disabled" : ""}>Save note</button>`
    : `<button class="ghost" data-action="open-note" type="button">Add a note</button>`;
  return `
    <div class="panel" data-overlay="1">
      <div class="sheet" data-sheet="1">
        <h2>${escapeHtml(task.task)}</h2>
        <p class="muted">${escapeHtml(task.who || "Unassigned")}</p>
        <div class="pct-grid">${buttons}</div>
        ${noteForm}
        <button class="plain" data-action="close-sheet" type="button">Close</button>
      </div>
    </div>
  `;
}

function render(): void {
  if (state.screen === "boot") {
    root.innerHTML = `<p class="muted">Loading…</p>`;
    return;
  }
  if (state.screen === "pin") {
    root.innerHTML = renderPin();
  } else if (state.screen === "house") {
    root.innerHTML = renderHouse();
  } else {
    root.innerHTML = renderHome();
  }
}

async function onLogin(): Promise<void> {
  const nameInput = document.querySelector<HTMLInputElement>("#name");
  state.name = nameInput?.value.trim() || state.name;
  if (!state.name || state.pin.length !== 4) {
    state.error = "Enter your name and 4-digit PIN.";
    render();
    return;
  }
  state.busy = true;
  render();
  try {
    const result = await login(state.name, state.pin);
    saveSession(result.token, result.name);
    state.name = result.name;
    state.pin = "";
    state.error = "";
    await refresh();
  } catch (err) {
    state.pin = "";
    state.busy = false;
    if (err instanceof ApiError) state.error = err.message;
    else state.error = "Could not sign in.";
    render();
  }
}

async function onSetPct(pct: number): Promise<void> {
  const house = currentHouse();
  const task = state.task;
  if (!house || !task) return;
  state.busy = true;
  render();
  try {
    const result = await setPct({
      house: house.name,
      row: task.row,
      task: task.task,
      currentPct: task.pct,
      pct,
    });
    const idx = house.tasks.findIndex((t) => t.row === task.row);
    if (idx >= 0) house.tasks[idx] = result.task;
    recount(house);
    state.task = result.task;
    state.banner = "";
    state.stale = false;
  } catch (err) {
    showError(err);
  } finally {
    state.busy = false;
    render();
  }
}

async function onSaveNote(): Promise<void> {
  const house = currentHouse();
  const task = state.task;
  const field = document.querySelector<HTMLTextAreaElement>("#note");
  if (!house || !task || !field) return;
  state.busy = true;
  render();
  try {
    const result = await addNote({
      house: house.name,
      row: task.row,
      task: task.task,
      text: field.value,
    });
    const idx = house.tasks.findIndex((t) => t.row === task.row);
    if (idx >= 0) house.tasks[idx] = result.task;
    state.task = result.task;
    state.noteOpen = false;
    state.banner = "";
  } catch (err) {
    showError(err);
  } finally {
    state.busy = false;
    render();
  }
}

root.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;

  const pin = target.closest<HTMLElement>("[data-pin]");
  if (pin) {
    const nameInput = document.querySelector<HTMLInputElement>("#name");
    if (nameInput) state.name = nameInput.value;
    const value = pin.dataset.pin || "";
    if (value === "clear") state.pin = "";
    else if (state.pin.length < 4) state.pin += value;
    render();
    return;
  }

  const pctBtn = target.closest<HTMLElement>("[data-pct]");
  if (pctBtn?.dataset.pct) {
    void onSetPct(Number(pctBtn.dataset.pct));
    return;
  }

  const actionEl = target.closest<HTMLElement>("[data-action]");
  const action = actionEl?.dataset.action;
  if (action === "login") {
    void onLogin();
    return;
  }
  if (action === "refresh") {
    void refresh();
    return;
  }
  if (action === "back") {
    state.screen = "home";
    state.houseName = null;
    state.task = null;
    state.doneOpen = false;
    render();
    return;
  }
  if (action === "toggle-done") {
    state.doneOpen = !state.doneOpen;
    render();
    return;
  }
  if (action === "open-note") {
    state.noteOpen = true;
    render();
    return;
  }
  if (action === "save-note") {
    void onSaveNote();
    return;
  }
  if (action === "close-sheet") {
    state.task = null;
    state.noteOpen = false;
    render();
    return;
  }

  if (target.dataset.overlay === "1") {
    state.task = null;
    state.noteOpen = false;
    render();
    return;
  }

  const houseBtn = target.closest<HTMLElement>("[data-house]");
  if (houseBtn?.dataset.house) {
    state.houseName = houseBtn.dataset.house;
    state.screen = "house";
    state.task = null;
    state.doneOpen = false;
    render();
    return;
  }

  const taskBtn = target.closest<HTMLElement>("[data-row]");
  if (taskBtn?.dataset.row) {
    const house = currentHouse();
    const row = Number(taskBtn.dataset.row);
    state.task = house?.tasks.find((t) => t.row === row) ?? null;
    state.noteOpen = false;
    render();
  }
});

root.addEventListener("input", (event) => {
  const target = event.target as HTMLInputElement;
  if (target.id === "name") state.name = target.value;
});

let pullStartY = 0;
let pulling = false;
root.addEventListener(
  "touchstart",
  (event) => {
    if (window.scrollY > 0) return;
    pullStartY = event.touches[0]?.clientY ?? 0;
    pulling = true;
  },
  { passive: true },
);
root.addEventListener(
  "touchmove",
  (event) => {
    if (!pulling) return;
    const pull = document.querySelector<HTMLElement>("#pull");
    const y = event.touches[0]?.clientY ?? 0;
    if (pull && y - pullStartY > 56) {
      pull.hidden = false;
      pull.textContent = "Pull to refresh";
      pull.classList.add("show");
    }
  },
  { passive: true },
);
root.addEventListener("touchend", () => {
  const pull = document.querySelector<HTMLElement>("#pull");
  if (pull?.classList.contains("show")) {
    pull.classList.remove("show");
    pull.hidden = true;
    pull.textContent = "";
    void refresh();
  }
  pulling = false;
});

render();
void boot();
