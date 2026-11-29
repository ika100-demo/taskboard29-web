# Design — 001 Start page that lists the tasks and creates a task through the Task API

Screens, states, focus and wording come from [ux.md](ux.md); this file fixes the modules, the server-side Task API client, the Server Action and the testing seams the acceptance tests use.

## Decisions

- The browser never calls the Task API. `app/page.tsx` (Server Component) loads the list on the server; the form submits to a **Server Action** (`app/actions.ts`) that calls the API. Chosen over a route handler because it adds no public HTTP endpoint and works with `useActionState` (pending state, kept values) out of the box. This follows the spec note "a Server Action or a route handler of this repo"; the pattern itself is fixed by the system plan, so no ADR.
- One server-only client module `lib/task-api.ts` owns `TASK_API_URL`, the 5-second timeout, response parsing and the mapping of every API answer to a small result union. Pages and actions never call `fetch` themselves (AC-001.6, AC-001.7). Client Components import from it with `import type` only.
- One shared module `lib/tasks.ts` (no server code, safe in the client bundle) holds the `Task` type, the three user-facing messages and `validateTaskInput`. The Client Component checks with it before anything is sent, the Server Action checks again, and the contract adapter uses it, so every side applies the same rule and message (AC-001.4).
- The list lives in client state after the first render: `TaskBoard` gets the server-loaded result and appends the task the `201` returned. No `revalidatePath` or `router.refresh()`: the spec requires the *returned* task to appear at the end without a reload, and a refetch could fail and replace a good list with the load error (ux.md States: a `201` in the list-error state keeps the error text).
- The timeout uses `AbortController` + `setTimeout` (not `AbortSignal.timeout`) so tests can drive it with `vi.useFakeTimers()`. The signal covers the request and reading the body.
- The page is `export const dynamic = "force-dynamic"`: it calls the API on every request and never at `next build` time.
- `/api/ready` stays independent of the Task API: the page shows the load error inline when the API is down (AC-001.6); taking the web pod out of rotation would only hide that message.
- Styles go into one CSS module per component (`task-form.module.css`, `task-list.module.css`) rather than `app/globals.css`, a template file updates may overwrite; the global classes `section`, `section-head`, `section-title`, `lead`, `btn btn-primary` are reused as they are.
- The starter content (`feature-card.tsx`, `icons.tsx`, hero, starter sections) is deleted with the page rewrite, because unused components under `app/` would lower the coverage gate; the starter assertions in `tests/page.test.tsx` and `e2e/home.spec.ts` change in the same task.
- No new dependencies.

## Modules

| Module | Responsibility | New / changed |
|---|---|---|
| `lib/tasks.ts` | `Task` type, messages, `validateTaskInput`, `isTask` (shared, client-safe) | new |
| `lib/task-api.ts` | server-side Task API client: `listTasks`, `createTask`, timeout, logging | new |
| `app/actions.ts` | `"use server"` `createTaskAction` and the form-state types | new |
| `app/_components/task-form.tsx` (+ `task-form.module.css`) | `"use client"` the "Add a task" form | new |
| `app/_components/task-list.tsx` (+ `task-list.module.css`) | list / "No tasks yet." / load error | new |
| `app/_components/task-board.tsx` | `"use client"` list state; renders `TaskList` and `TaskForm` | new |
| `app/page.tsx` | async Server Component: `listTasks()` → `<TaskBoard initial=… />` | changed |
| `tests/contract/adapter.ts` | wires the contract check to `validateTaskInput` and `TaskForm` | changed |
| `docs/env-vars.md` | documents `TASK_API_URL` | changed |

## Contract

### Upstream (binding, from the system plan)

`GET {TASK_API_URL}/tasks` and `POST {TASK_API_URL}/tasks` exactly as in spec.md `## Contract`. The web server sends `Content-Type: application/json`, `Accept: application/json`, body `{"title": <as entered, not trimmed>, "due_date": <date input value> | null}` (`""` becomes `null`), and never retries.

### `lib/tasks.ts` (shared)

```ts
export interface Task { id: string; title: string; due_date: string | null }
export const TITLE_MESSAGE = "Enter a title of 1 to 200 characters.";
export const LOAD_ERROR = "Tasks could not be loaded. Try again later.";
export const SAVE_ERROR = "The task could not be saved. Try again.";
export type FieldErrors = Partial<Record<"title" | "due_date", string>>;

/** {} when valid. title is invalid (TITLE_MESSAGE) when it is not a string (missing, null, number),
 *  whitespace-only (incl. ""), or longer than 200 code points ([...title].length).
 *  due_date is not checked: the date input yields only YYYY-MM-DD or "". */
export function validateTaskInput(body: Record<string, unknown>): FieldErrors;

/** true for a plain object with string id, string title, due_date string|null. */
export function isTask(value: unknown): value is Task;
```

### `lib/task-api.ts` (server only; runtime imports only from `app/page.tsx` and `app/actions.ts`)

```ts
export const TASK_API_TIMEOUT_MS = 5000;

/** process.env.TASK_API_URL ?? "http://localhost:8080", read on every call, trailing "/" stripped. */
export function taskApiUrl(): string;

export type ListResult = { ok: true; tasks: Task[] } | { ok: false };
/** ok only for 200 with a JSON array whose every item isTask; order kept as returned. Anything else
 *  (other status, non-JSON, non-array, malformed item, network error, timeout) is { ok: false }. Never throws. */
export function listTasks(): Promise<ListResult>;

export type CreateResult =
  | { kind: "created"; task: Task }           // 201 whose body isTask
  | { kind: "invalid"; fields: FieldErrors }  // 422 with at least one placeable entry
  | { kind: "failed" };                       // everything else
/** Never throws. */
export function createTask(input: { title: string; due_date: string | null }): Promise<CreateResult>;
```

422 mapping (AC-001.5): `body.detail` must be an array; for each entry the field is the last element of `loc` when `loc` is an array, or `loc` itself when it is a string; an entry whose field is `title` or `due_date` and whose `msg` is a string is placed, first one per field wins. No placeable entry, a non-JSON body or no `detail` array → `failed` (AC-001.7). A `201` whose body is not a `Task` → `failed`.

Every failure is logged once through `@/lib/logger`: `logger.warn("task api call failed", { op: "list" | "create", status?: number, reason: "status" | "body" | "timeout" | "network" })`. Titles are never logged.

### `app/actions.ts`

```ts
"use server";
export interface TaskFormValues { title: string; due_date: string }   // raw input values, "" when empty
export type TaskFormState =
  | { status: "idle"; values: TaskFormValues }
  | { status: "created"; task: Task; values: { title: ""; due_date: "" } }
  | { status: "invalid"; fields: FieldErrors; values: TaskFormValues }   // own check or 422
  | { status: "failed"; form: typeof SAVE_ERROR; values: TaskFormValues };
export async function createTaskAction(prev: TaskFormState, formData: FormData): Promise<TaskFormState>;
```

Pseudocode: read `title` and `due_date` from `formData` as strings (missing → `""`); `fields = validateTaskInput({ title })`; non-empty → `invalid` without calling the API (AC-001.4); else `createTask({ title, due_date: due_date || null })`, mapped one to one to `created` / `invalid` / `failed`. It calls no `revalidatePath`, `redirect` or `cookies`, so tests can call it directly outside the Next runtime. The file exports only the async action and types (a `"use server"` file allows no other runtime exports).

### `app/_components/task-form.tsx`

```ts
"use client";
export const initialTaskFormState: TaskFormState; // { status: "idle", values: { title: "", due_date: "" } }
export function TaskForm(props: {
  onCreated: (task: Task) => void;
  action?: (prev: TaskFormState, formData: FormData) => Promise<TaskFormState>; // default createTaskAction
}): JSX.Element;
```

- `useActionState(wrapped, initialTaskFormState)`; `wrapped` first runs `validateTaskInput` in the browser and returns `invalid` without calling `action`, so nothing is sent (AC-001.4); otherwise it calls `action`.
- Inputs are controlled (`useState`), so values are kept on every result but `created`; on `created` both are cleared, focus moves to the title, `onCreated(task)` runs once per result, and the `role="status"` region reads "Task added." (AC-001.3).
- DOM (ux.md S1): `<section aria-labelledby="add-task-title">` with `<h2 id="add-task-title">Add a task</h2>` and the form; `<label for="task-title">Title</label>` + `<input id="task-title" name="title">` with no `required` or `maxLength`, its message in `<p id="task-title-error">`; `<label for="task-due-date">Due date (optional)</label>` + `<input id="task-due-date" type="date" name="due_date">`, its message in `<p id="task-due-date-error">`. Each input has `aria-describedby` pointing at its message and `aria-invalid="true"` while it has one. The form message is a `<p role="alert">` above the button; the button reads "Add task", and "Adding…" with `disabled` while pending. A submit clears earlier messages. Focus: invalid title → title; 422 with entries → first field with a message (title before date); failed → stays on the button; page load → none.

### `app/_components/task-list.tsx` and `task-board.tsx`

```ts
export function TaskList(props: { tasks: Task[] | null }): JSX.Element; // null = load error; no "use client" needed
export function TaskBoard(props: { initial: ListResult }): JSX.Element;  // "use client"
```

`TaskList` renders inside `<section aria-labelledby="task-list-title">` with a visually hidden `<h2 id="task-list-title">Task list</h2>` one of: an `<ol>` of `<li>` (title as text, then `Due <time dateTime={d}>{d}</time>` only when `due_date` is not null) for a non-empty array (AC-001.1); "No tasks yet." for `[]` (AC-001.2); `LOAD_ERROR` for `null` (AC-001.6). `TaskBoard` keeps `tasks: Task[] | null` (`null` when `initial.ok` is false), renders `TaskList` then `TaskForm`, and on `onCreated` appends only when `tasks` is not `null` (AC-001.3).

### `app/page.tsx`

```ts
export const dynamic = "force-dynamic";
export default async function HomePage(): Promise<JSX.Element>;
// <main id="main-content"><h1>Tasks</h1><TaskBoard initial={await listTasks()} /></main>
```

### Testing seams (for the acceptance tests)

- The Task API is reached only through global `fetch`; tests stub it (`vi.stubGlobal("fetch", …)`) and assert the URL `${TASK_API_URL}/tasks`, the method and the JSON body. `TASK_API_URL` is read per call, so `vi.stubEnv` works.
- The page renders in Vitest as `render(await HomePage())`.
- `createTaskAction` and `TaskForm` run in jsdom without the Next runtime; `TaskForm`'s `action` prop accepts a fake.
- Timeouts: a stubbed `fetch` that never settles but rejects when its `signal` aborts, plus `vi.advanceTimersByTime(TASK_API_TIMEOUT_MS)`.

## Data

None in this repo: the Task API stores the tasks.
