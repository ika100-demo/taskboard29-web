import { logger } from "@/lib/logger";
import { isTask, type FieldErrors, type Task } from "@/lib/tasks";

// Server-side only: imported at runtime from app/page.tsx and app/actions.ts.

export const TASK_API_TIMEOUT_MS = 5000;

type Op = "list" | "create";
type Reason = "status" | "body" | "timeout" | "network";

/** process.env.TASK_API_URL ?? "http://localhost:8080", read on every call, trailing "/" stripped. */
export function taskApiUrl(): string {
  const url = process.env.TASK_API_URL || "http://localhost:8080";
  return url.replace(/\/+$/, "");
}

export type ListResult = { ok: true; tasks: Task[] } | { ok: false };

export type CreateResult =
  | { kind: "created"; task: Task }
  | { kind: "invalid"; fields: FieldErrors }
  | { kind: "failed" };

type Raw =
  | { ok: true; status: number; json: unknown; parsed: boolean }
  | { ok: false; reason: "timeout" | "network" };

async function request(path: string, init: RequestInit): Promise<Raw> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TASK_API_TIMEOUT_MS);
  try {
    const res = await fetch(`${taskApiUrl()}${path}`, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    });
    const text = await res.text();
    let json: unknown = undefined;
    let parsed = true;
    try {
      json = JSON.parse(text);
    } catch {
      parsed = false;
    }
    return { ok: true, status: res.status, json, parsed };
  } catch {
    return { ok: false, reason: controller.signal.aborted ? "timeout" : "network" };
  } finally {
    clearTimeout(timer);
  }
}

function logFailure(op: Op, reason: Reason, status?: number): void {
  logger.warn("task api call failed", status === undefined ? { op, reason } : { op, status, reason });
}

export async function listTasks(): Promise<ListResult> {
  const raw = await request("/tasks", { method: "GET", headers: { Accept: "application/json" } });
  if (!raw.ok) {
    logFailure("list", raw.reason);
    return { ok: false };
  }
  if (raw.status !== 200) {
    logFailure("list", "status", raw.status);
    return { ok: false };
  }
  if (!raw.parsed || !Array.isArray(raw.json) || !raw.json.every(isTask)) {
    logFailure("list", "body", raw.status);
    return { ok: false };
  }
  return { ok: true, tasks: raw.json };
}

function placeFields(json: unknown): FieldErrors {
  const fields: FieldErrors = {};
  if (typeof json !== "object" || json === null) return fields;
  const detail = (json as Record<string, unknown>).detail;
  if (!Array.isArray(detail)) return fields;
  for (const entry of detail) {
    if (typeof entry !== "object" || entry === null) continue;
    const { loc, msg } = entry as Record<string, unknown>;
    const field = Array.isArray(loc) ? loc[loc.length - 1] : loc;
    if ((field === "title" || field === "due_date") && typeof msg === "string") {
      const key: "title" | "due_date" = field;
      if (fields[key] === undefined) fields[key] = msg;
    }
  }
  return fields;
}

export async function createTask(input: {
  title: string;
  due_date: string | null;
}): Promise<CreateResult> {
  const raw = await request("/tasks", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ title: input.title, due_date: input.due_date }),
  });
  if (!raw.ok) {
    logFailure("create", raw.reason);
    return { kind: "failed" };
  }
  if (raw.status === 201) {
    if (raw.parsed && isTask(raw.json)) return { kind: "created", task: raw.json };
    logFailure("create", "body", raw.status);
    return { kind: "failed" };
  }
  if (raw.status === 422) {
    const fields = raw.parsed ? placeFields(raw.json) : {};
    if (Object.keys(fields).length > 0) return { kind: "invalid", fields };
    logFailure("create", "body", raw.status);
    return { kind: "failed" };
  }
  logFailure("create", "status", raw.status);
  return { kind: "failed" };
}
