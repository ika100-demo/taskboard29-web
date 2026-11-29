---
spec_id: 001-start-page-that-lists-the-tasks-and
title: Start page that lists the tasks and creates a task through the Task API
status: done
priority: P1
shape: web-nextjs
parent: ika100-demo/taskboard29-gitops:001-persistent-tasks-in-postgres-with-a-web
---

# 001 — Start page that lists the tasks and creates a task through the Task API

## Problem

The Task API keeps tasks only in the memory of its running process: every restart or redeploy loses all of them, and two instances would each hold a different list. The web site is still the starter page, so a person can reach tasks only by calling the API by hand. Now that the API's request and response shapes exist, tasks should be kept in the system's Postgres database, and people should see and create tasks in the browser.

## System context

Slice of the system plan `001-persistent-tasks-in-postgres-with-a-web` in `ika100-demo/taskboard29-gitops` for `taskboard29-web` (web-nextjs). The system criteria and the contract below are binding: every criterion of this spec implements one of them and names it: `(system AC-<NNN>.<n>)`.

### System criteria

- **AC-001.3** Given tasks exist, when a person opens the web site's start page, then the page lists every task the Task API returns from `GET /tasks`, oldest first, each showing its title and, when it has one, its due date as `YYYY-MM-DD`; a task without a due date shows no date.
- **AC-001.4** Given no task exists, when a person opens the web site's start page, then the page shows the text "No tasks yet." and the form to create a task.
- **AC-001.5** Given the start page is open, when a person enters the title "Buy milk", optionally picks a due date, and submits the form, then the new task appears at the end of the list without the person reloading the page, the form's title field is empty again, and `GET /tasks` on the Task API lists the task with the same title and due date.
- **AC-001.6** Given the start page is open, when a person submits the form with an empty or whitespace-only title, or a title longer than 200 characters, then the page shows the message "Enter a title of 1 to 200 characters." next to the title field, keeps the entered values, and no task is created.
- **AC-001.7** Given the Task API is unreachable or answers with an error, when a person opens the start page, then the page shows "Tasks could not be loaded. Try again later." instead of the list; when a person submits a valid task in that state, the page shows "The task could not be saved. Try again." and keeps the entered values.

### Contract

All calls are unauthenticated JSON over HTTP inside the dev namespace (Non-goals: no access control). Only the web server calls the Task API, at `TASK_API_URL` (`http://taskboard29-api` in the cluster). Shapes are those of the Task API's spec 001, unchanged.

### `POST /tasks` (provider: taskboard29-api, consumer: taskboard29-web)

Request body, JSON object (other fields ignored):

| Field | Type | Rules |
|---|---|---|
| `title` | string | required, not `null`; 1 to 200 characters; not whitespace-only; stored and returned as sent, not trimmed |
| `due_date` | string or `null` | optional, default `null`; exactly `YYYY-MM-DD` and a real calendar date; past dates allowed. The web site sends the value of its date input, or `null` when it is empty |

Responses:

- `201`: the stored task `{"id": "<opaque non-empty string>", "title": "<as sent>", "due_date": "YYYY-MM-DD" | null}`; it is committed to the database before the response is sent.
- `422`: invalid input, nothing stored; body described in Errors.
- `503`: the database cannot be reached, nothing stored; body `{"detail": "The task store is unavailable."}`.

### `GET /tasks` (provider: taskboard29-api, consumer: taskboard29-web)

- `200`: JSON array of every stored task, in creation order (oldest first), each exactly `{"id", "title", "due_date"}` as its create response returned them; `[]` when none exists. No query parameters, no pagination.
- `503`: the database cannot be reached; body `{"detail": "The task store is unavailable."}`.

### Probes of taskboard29-api (caller: the platform)

- `GET /health`: `200` `{"status": "ok"}` whenever the process runs, independent of the database.
- `GET /ready`: `200` `{"status": "ready"}` when a check query (`SELECT 1`) succeeds within 2 seconds, else `503` `{"status": "not ready"}`. Each call checks again; a failure is never cached, so readiness returns at the next probe after the database is back (kubelet probes every 10 seconds, well inside the 30 seconds of AC-001.2).

### Database (provider: the gitops entry, consumer: taskboard29-api)

The CloudNativePG Secret of `postgres` gives `DATABASE_URL` (a `postgresql://` URI) and `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`. The API creates its own table on first connection; no other component reads the database.

### Rules

The rule ids are the pydantic error `type` values the Task API already returns in `detail[].type`, so the provider meets the contract with its spec 001 validation unchanged.

```yaml
rules:
  - id: missing
    endpoint: POST /tasks
    field: title
    kind: required
    value: true
    provider: taskboard29-api
    consumers: [taskboard29-web]
  - id: string_too_short
    endpoint: POST /tasks
    field: title
    kind: min_length
    value: 1
    provider: taskboard29-api
    consumers: [taskboard29-web]
  - id: string_too_long
    endpoint: POST /tasks
    field: title
    kind: max_length
    value: 200
    provider: taskboard29-api
    consumers: [taskboard29-web]
```

Rules no tool checks: a whitespace-only `title` is rejected by both sides (the API answers `422` with `loc` `["body", "title"]` and `type` `value_error`); the web site's own check shows "Enter a title of 1 to 200 characters." for every one of these title cases and sends nothing. Length counts characters (Unicode code points), not bytes, on both sides. `due_date` must be a real `YYYY-MM-DD` date; the web site's date input produces only that form or nothing.

### Errors

```yaml
errors:
  status: 422
  body:
    list: detail
    field: loc
    rule: type
    message: msg
  unlisted:
    message: "The task could not be saved. Try again."
```

A `422` body is FastAPI's standard validation error: `{"detail": [{"type": "<rule id or other pydantic type>", "loc": ["body", "<field>"], "msg": "<text>", "input": <value>}]}`. `loc` is a path whose last element names the field; the consumer matches the field by that last element and also accepts `loc` given as a plain string. The web site shows the `msg` of an entry for `title` next to the title field and of an entry for `due_date` next to the date input, and keeps the entered values; a `422` with no entry it can place is treated as unlisted.

Any other response to `POST /tasks` (including `503`, any `5xx`, a body that is not JSON, no answer, or a timeout) is unlisted: the page shows "The task could not be saved. Try again." with no field message and keeps the entered values. For `GET /tasks`, anything other than `200` with a JSON array (including `503`, no answer or a timeout) makes the page show "Tasks could not be loaded. Try again later." and no list.

### Timeouts

- Web server to `GET /tasks`: 5 seconds in total, no retry; on timeout or connection error the page shows "Tasks could not be loaded. Try again later."
- Web server to `POST /tasks`: 5 seconds in total, no retry (a retry could create the task twice); on timeout or connection error the page shows "The task could not be saved. Try again." and keeps the values.
- Task API to Postgres: connect timeout 2 seconds, statement timeout 5 seconds; a request that cannot get a working connection answers `503` within 10 seconds and never hangs. Connections are re-established per request after a failure, so no restart is needed when the database comes back.
- `GET /ready`: its check query has 2 seconds; slower counts as not ready.

### Contract rules

Copy: `contract/001-persistent-tasks-in-postgres-with-a-web.json`, from plan `001-persistent-tasks-in-postgres-with-a-web` at `ika100-demo/taskboard29-gitops@8950a6e`. The repo's contract check reads it.

| Rule | Endpoint | Field | Kind | Value | Status | Role |
|---|---|---|---|---|---|---|
| missing | POST /tasks | title | required | True | 422 | consumer |
| string_too_long | POST /tasks | title | max_length | 200 | 422 | consumer |
| string_too_short | POST /tasks | title | min_length | 1 | 422 | consumer |

Errors: status 422; body `detail[]` of objects with `loc`, `type`, `msg`; responses the contract does not list: show "The task could not be saved. Try again.".

### Provided by the system

The gitops part of this plan wires these for this repo; rely on them, do not ask for them again:

- env `TASK_API_URL=http://taskboard29-api`

### Notes for this repo

TASK_API_URL (default http://localhost:8080 for local runs) is read on the server only; the browser talks to the web
server (a Server Action or a route handler of this repo), never to the Task API, because the API is reached by its
in-cluster service name. Document TASK_API_URL in docs/env-vars.md. Smoke tests that create tasks are @smoke @writes
with `smoke-<uuid>` titles; keep a read-only @smoke check that the start page loads.

## Stories

<!-- As a <persona>, I want <goal>, so that <benefit>. -->

## Acceptance criteria

- **AC-001.1** Given `GET {TASK_API_URL}/tasks` answers `200` with tasks, when a person opens the start page `/`, then the page lists every returned task in the returned order (oldest first), each showing its `title` and, when `due_date` is not null, the date as `YYYY-MM-DD`; a task with `due_date` null shows no date (system AC-001.3)
- **AC-001.2** Given `GET {TASK_API_URL}/tasks` answers `200` with `[]`, when a person opens the start page, then the page shows the text "No tasks yet." and the create form with a title field and a date input for the due date (system AC-001.4)
- **AC-001.3** Given the start page is open, when a person enters the title "Buy milk", optionally picks a due date and submits, then the web server sends `POST {TASK_API_URL}/tasks` with `{"title": "Buy milk", "due_date": "YYYY-MM-DD" or null}`, and on `201` the returned task appears at the end of the list without a page reload and the title field is empty again (system AC-001.5)
- **AC-001.4** Given the start page is open, when a person submits an empty or whitespace-only title or one longer than 200 characters, then the page shows "Enter a title of 1 to 200 characters." next to the title field, keeps the entered values and sends no request to the Task API (system AC-001.6)
- **AC-001.5** Given the Task API answers `POST /tasks` with `422` and a `detail` entry whose `loc` ends in `title`, when the form shows the response, then the page shows that entry `msg` next to the title field and keeps the entered values; an entry whose `loc` ends in `due_date` shows its `msg` next to the date input (system AC-001.6)
- **AC-001.6** Given `GET {TASK_API_URL}/tasks` cannot be reached, takes longer than 5 seconds, or answers anything but `200` with a JSON array, when a person opens the start page, then the page shows "Tasks could not be loaded. Try again later." and no task list (system AC-001.7)
- **AC-001.7** Given `POST {TASK_API_URL}/tasks` cannot be reached, takes longer than 5 seconds, or answers any status other than `201` and `422` (for example `503`), when a person submits a valid task, then the page shows "The task could not be saved. Try again." with no field message and keeps the entered values (system AC-001.7)

## Non-goals

## Assumptions

<!-- Spec 149: decisions taken by default, approved with the spec. One bullet each: - **A1** <the decision> (other option: <…>; affects AC-…). A revised one is struck through (~~…~~), never deleted. -->

## Open questions

<!-- Only what may not be decided by default (spec 149): security or access, money, destroying or migrating data, or a request too ambiguous to build. Approval is refused while any is open. Strike answered ones (~~…~~) and fold the answer into the criteria. -->

<!-- Priority levels (spec 196) for the product-manager's PRIORITY line: P0 an outage, data loss, a security problem, or something that blocks all other work; P1 a normal bug or feature; the fallback when nothing signals urgency; P2 cosmetic, a convenience, or something with an easy workaround. A reason is "P<n>: <phrase>", one of: P0: outage, data loss, security problem, blocks all other work; P1: normal bug or feature; P2: cosmetic, convenience, easy workaround. -->

## Changelog

- 2026-11-29 created from the system plan, with its criteria (spec 147)
- 2026-11-29 approved
- 2026-11-29 building
- 2026-11-29 done
