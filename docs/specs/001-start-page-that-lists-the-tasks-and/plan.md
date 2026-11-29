---
spec_id: 001-start-page-that-lists-the-tasks-and
shape: web-nextjs
spec_hash: 0e1288cbf608
summary: Start page that lists the tasks from the Task API and creates a task through a Server Action
tasks:
  - id: t1
    title: Add the shared task module and the server-side Task API client
    files: [lib/tasks.ts, lib/task-api.ts, docs/env-vars.md]
    covers: [AC-001.1, AC-001.3, AC-001.4, AC-001.5, AC-001.6, AC-001.7]
    parallel_safe: true
    depends_on: []
    done: true
  - id: t2
    title: Add the create-task Server Action, the task form and the contract adapter
    files: [app/actions.ts, app/_components/task-form.tsx, app/_components/task-form.module.css, tests/contract/adapter.ts]
    covers: [AC-001.3, AC-001.4, AC-001.5, AC-001.7]
    parallel_safe: true
    depends_on: [t1]
    done: true
  - id: t3
    title: Add the task list component (list, empty, load error)
    files: [app/_components/task-list.tsx, app/_components/task-list.module.css]
    covers: [AC-001.1, AC-001.2, AC-001.6]
    parallel_safe: true
    depends_on: [t1]
    done: true
  - id: t4
    title: Replace the starter page with the task board
    files: [app/page.tsx, app/_components/task-board.tsx, app/_components/feature-card.tsx, app/_components/icons.tsx, tests/page.test.tsx, e2e/home.spec.ts]
    covers: [AC-001.1, AC-001.2, AC-001.3, AC-001.6]
    parallel_safe: false
    depends_on: [t2, t3]
    done: true
  - id: t5
    title: Add the start-page smoke tests (read-only and @writes)
    files: [e2e/smoke.spec.ts]
    covers: [AC-001.1, AC-001.3]
    parallel_safe: true
    depends_on: []
    done: true
---

# Plan — 001 Start page that lists the tasks and creates a task through the Task API

Contract, signatures and module boundaries: [design.md](design.md). Screens, states, wording and focus: [ux.md](ux.md). Levels: t1, t5 → t2, t3 → t4. No gitops task: `TASK_API_URL=http://taskboard29-api` is wired by the system plan's gitops part.

## t1 — Add the shared task module and the server-side Task API client

**Files:** lib/tasks.ts, lib/task-api.ts, docs/env-vars.md
**Covers:** AC-001.1, AC-001.3, AC-001.4, AC-001.5, AC-001.6, AC-001.7
**Goal:** the two library modules every later task imports: the client-safe `lib/tasks.ts` (type, messages, validation) and the server-only `lib/task-api.ts` that is the only code calling the Task API.

**Implementation notes:**
- `lib/tasks.ts` exactly as design.md `### lib/tasks.ts`: `Task`, `TITLE_MESSAGE`, `LOAD_ERROR`, `SAVE_ERROR`, `FieldErrors`, `validateTaskInput`, `isTask`. Length in code points (`[...title].length`), whitespace-only via `title.trim() === ""`; never trim the value itself.
- `lib/task-api.ts`: `taskApiUrl()` reads `process.env.TASK_API_URL` on every call (default `http://localhost:8080`, strip a trailing `/`).
- One private `request(method, body?)` helper: `AbortController` + `setTimeout(abort, TASK_API_TIMEOUT_MS)` cleared in `finally`; the signal is passed to `fetch` and the body is read (`await res.text()`, then `JSON.parse` in a try) before the timer is cleared; `cache: "no-store"`; JSON headers on POST.
- `listTasks()`: `{ ok: true, tasks }` only for `200` + array whose every item `isTask`; everything else `{ ok: false }`; never throws.
- `createTask()`: `201` + `isTask` body → `created`; `422` → the `detail` mapping of design.md (last `loc` element or string `loc`, fields `title`/`due_date`, first `msg` wins) → `invalid`, or `failed` when nothing is placeable; anything else, network error or timeout → `failed`. No retry.
- Log each failure once with `logger.warn("task api call failed", { op, status?, reason })`; never log titles.
- `docs/env-vars.md`: add a "Task API" table with `TASK_API_URL` (default `http://localhost:8080`, server-only, the cluster value `http://taskboard29-api` comes from the gitops entry; must never be `NEXT_PUBLIC_`).

**Done when:** `devbox run quality` is clean; the acceptance tests that exercise `lib/tasks.ts` and `lib/task-api.ts` directly (validation boundaries of AC-001.4, response mapping and 5-second timeout of AC-001.5–AC-001.7) pass.

## t2 — Add the create-task Server Action, the task form and the contract adapter

**Files:** app/actions.ts, app/_components/task-form.tsx, app/_components/task-form.module.css, tests/contract/adapter.ts
**Covers:** AC-001.3, AC-001.4, AC-001.5, AC-001.7
**Goal:** the "Add a task" section: a Client Component form posting to a Server Action, with every message, focus rule and pending state of ux.md, and the contract check wired to it.

**Implementation notes:**
- `app/actions.ts`: `"use server"`; types `TaskFormValues`, `TaskFormState` and `createTaskAction` as in design.md; validates again on the server, then calls `createTask` with `due_date: due_date || null`; no `revalidatePath`/`redirect`/`cookies`; no non-async runtime exports.
- `app/_components/task-form.tsx`: `"use client"`; exports `initialTaskFormState` and `TaskForm({ onCreated, action = createTaskAction })`; `useActionState` with a wrapper that runs `validateTaskInput` first and returns `invalid` without calling `action`.
- Controlled inputs; on `created` clear both, focus the title, call `onCreated(task)` once per result object (effect keyed on the state object), set the status region to "Task added.".
- DOM ids, labels, `aria-describedby`, `aria-invalid`, `role="alert"` form message above the button, visually hidden `role="status"` region, button "Add task"/"Adding…" + `disabled` while pending; title input without `required`/`maxLength` (design.md, ux.md S1).
- Focus after each result as in ux.md Accessibility; no focus move on first render.
- `task-form.module.css`: field layout, message style with an `aria-hidden` "!" icon, thicker border for `[aria-invalid="true"]`, `.visuallyHidden`; colours from the `app/globals.css` tokens (4.5:1 in both themes).
- `tests/contract/adapter.ts`: `base` returns `{ title: "Buy milk", due_date: null }`; `validate` returns `validateTaskInput(body)`; `showResponse` stubs global `fetch` to answer with `{ status, body }` as JSON, renders `<TaskForm onCreated={() => {}} />`, enters "Buy milk", submits, waits for the result and returns `{ fields: { title?, due_date? } read from #task-title-error / #task-due-date-error, form: the role="alert" text }`, then cleans up (unstub, unmount).

**Done when:** `devbox run quality` is clean, `tests/contract.test.ts` passes (every case of `contract/001-persistent-tasks-in-postgres-with-a-web.json`), and the acceptance tests for AC-001.4, AC-001.5 and AC-001.7 that render `TaskForm` or call `createTaskAction` pass.

## t3 — Add the task list component (list, empty, load error)

**Files:** app/_components/task-list.tsx, app/_components/task-list.module.css
**Covers:** AC-001.1, AC-001.2, AC-001.6
**Goal:** the "Task list" section in its three states.

**Implementation notes:**
- `TaskList({ tasks: Task[] | null })`, no `"use client"` (it is rendered inside the client `TaskBoard` and needs no hooks).
- `<section aria-labelledby="task-list-title">` with a visually hidden `h2` "Task list".
- Non-empty array: `<ol>`, one `<li>` per task in the given order; title as plain text (wraps, never truncated); `Due <time dateTime={d}>{d}</time>` only when `due_date` is not null.
- `[]`: "No tasks yet."; `null`: `LOAD_ERROR` as plain text, no list.
- `task-list.module.css`: item layout with the date wrapping below the title on narrow screens, `.visuallyHidden`, no animation.

**Done when:** `devbox run quality` is clean and the acceptance tests for AC-001.1, AC-001.2 and AC-001.6 that render `TaskList` directly pass.

## t4 — Replace the starter page with the task board

**Files:** app/page.tsx, app/_components/task-board.tsx, app/_components/feature-card.tsx, app/_components/icons.tsx, tests/page.test.tsx, e2e/home.spec.ts
**Covers:** AC-001.1, AC-001.2, AC-001.3, AC-001.6
**Goal:** `/` loads the tasks on the server and shows the board; a created task is appended without a reload.

**Implementation notes:**
- `app/_components/task-board.tsx`: `"use client"`; `TaskBoard({ initial: ListResult })` (`import type` from `lib/task-api.ts`); state `tasks: Task[] | null`; renders `TaskList` then `TaskForm`; `onCreated` appends only when `tasks` is not `null`.
- `app/page.tsx`: `export const dynamic = "force-dynamic"`; async `HomePage` renders `<main id="main-content">`, `h1` "Tasks", `<TaskBoard initial={await listTasks()} />`. Remove the hero and starter sections.
- Delete `app/_components/feature-card.tsx` and `app/_components/icons.tsx` (only the starter page uses them).
- `tests/page.test.tsx`: replace the starter assertions with template-level checks of the new page (main landmark `id="main-content"`, a single `h1` "Tasks", `h2` order "Task list", "Add a task"), rendering with `render(await HomePage())` and a stubbed `fetch`. If the testers already replaced this file with acceptance tests, leave it as it is.
- `e2e/home.spec.ts`: change the `h1` name to "Tasks" and drop the removed "Check health" link check (keep the `request.get("/api/health")` check); the e2e run has no Task API, so the page shows the load error, which these checks tolerate.

**Done when:** `devbox run ci` passes (coverage gate included) and every acceptance test of AC-001.1, AC-001.2, AC-001.3 and AC-001.6 passes.

## t5 — Add the start-page smoke tests (read-only and @writes)

**Files:** e2e/smoke.spec.ts
**Covers:** AC-001.1, AC-001.3
**Goal:** checks the deployed start page in every environment, and the create flow in dev only.

**Implementation notes:**
- Keep the read-only test "the root page loads at the base URL @smoke" and make it assert the `h1` "Tasks" and that the list section shows either a list or "No tasks yet." (not the load error, so a broken API wiring fails the smoke run).
- Add "creating a task appends it to the list @smoke @writes": title `smoke-<crypto.randomUUID()>`, fill "Title", submit "Add task", expect that title as the last list item and the title field empty; it never touches other tasks.
- Selectors by role and label only (`getByLabel("Title")`, `getByRole("button", { name: "Add task" })`), as fixed in ux.md.

**Done when:** `devbox run quality` is clean; the smoke tests run in the post-deploy `devbox run smoke` (not part of `ci`).
