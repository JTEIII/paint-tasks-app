import { getDeviceId, getToken } from "./session.ts";
import type { HouseRecord, TaskRecord } from "../shared/types.ts";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface ApiEnvelope<T> {
  ok: boolean;
  status: number;
  error?: string;
  data?: T;
}

function apiUrl(): string {
  return (import.meta.env.VITE_API_URL || "").trim();
}

export function hasApiUrl(): boolean {
  return apiUrl().length > 0;
}

async function post<T>(payload: Record<string, unknown>): Promise<T> {
  const url = apiUrl();
  if (!url) {
    throw new ApiError(0, "This copy of the app is not connected yet.");
  }
  const token = getToken();
  const body = {
    ...payload,
    deviceId: getDeviceId(),
    ...(token ? { token } : {}),
  };
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Could not reach the sheet. Check cell signal and try again.");
  }
  let parsed: ApiEnvelope<T>;
  try {
    parsed = (await response.json()) as ApiEnvelope<T>;
  } catch {
    throw new ApiError(response.status, "The sheet sent a reply the app could not read.");
  }
  if (!parsed.ok) {
    throw new ApiError(parsed.status || response.status, parsed.error || "Something went wrong.");
  }
  return parsed.data as T;
}

export async function login(name: string, pin: string): Promise<{ token: string; name: string }> {
  return post({ action: "login", name, pin });
}

export async function whoami(): Promise<{ name: string }> {
  return post({ action: "whoami" });
}

export async function listHouses(): Promise<{ houses: HouseRecord[] }> {
  return post({ action: "list" });
}

export async function setPct(input: {
  house: string;
  row: number;
  task: string;
  currentPct: number | null;
  pct: number;
}): Promise<{ task: TaskRecord }> {
  return post({ action: "setPct", ...input });
}

export async function addNote(input: {
  house: string;
  row: number;
  task: string;
  text: string;
}): Promise<{ task: TaskRecord }> {
  return post({ action: "addNote", ...input });
}
