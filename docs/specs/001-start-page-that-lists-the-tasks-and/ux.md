---
spec_id: 001-start-page-that-lists-the-tasks-and
spec_hash: 0e1288cbf608
---

# UX — 001 Start page that lists the tasks and creates a task through the Task API

The spec has no stories, so the flows below follow the criteria: one flow per thing a person does on the start page. One screen only: the start page `/` replaces the starter content of `app/page.tsx`. The root layout (skip link, `SiteHeader`, `SiteFooter`) stays as it is.

## Flows

### F1 View the tasks

1. The person opens `/`. The web server calls `GET {TASK_API_URL}/tasks` before it sends the page. (AC-001.1, AC-001.2, AC-001.6)
2. With a non-empty `200` array, the page shows the heading "Tasks", then the task list in the returned order (oldest first), each item showing its title and, only when `due_date` is not null, its date as `YYYY-MM-DD`. Below the list is the "Add a task" form. (AC-001.1)
3. With `200` and `[]`, the page shows "No tasks yet." where the list would be, and the form below it. (AC-001.2)
4. If the call fails (no answer, more than 5 seconds, or anything but `200` with a JSON array), the page shows "Tasks could not be loaded. Try again later." where the list would be, with no list. The form is still shown. (AC-001.6)

### F2 Add a task

1. The person moves focus to the "Title" field and types "Buy milk". (AC-001.3)
2. Optionally the person picks a date in the "Due date (optional)" date input. (AC-001.3)
3. The person activates "Add task" (button or Enter in a field). The button shows "Adding…" and is disabled while the request runs, so a double click cannot send two requests. (AC-001.3)
4. The web server sends `POST {TASK_API_URL}/tasks` with `{"title": "Buy milk", "due_date": "<YYYY-MM-DD>" | null}`. (AC-001.3)
5. On `201` the returned task is added as the last list item without a page reload; if the page showed "No tasks yet.", that text is replaced by a list with the one task. The title field is empty again and gets the focus; the date input is cleared too. A status line reads "Task added." (AC-001.3)

### F3 Submit an invalid title

1. The person submits with an empty title, a title of only spaces, or a title longer than 200 characters. (AC-001.4)
2. The page checks the title in the browser and on the web server before any call; it sends nothing to the Task API. (AC-001.4)
3. The page shows "Enter a title of 1 to 200 characters." directly below the title field, marks the field invalid, keeps the title and the date as entered, and moves focus to the title field. (AC-001.4)
4. The person corrects the title and submits again (F2); the field message disappears on that submit. (AC-001.4)

### F4 The Task API rejects the input

1. The person submits a title the page accepts; the Task API answers `422`. (AC-001.5)
2. For a `detail` entry whose `loc` ends in `title` (or is the string `title`), its `msg` is shown below the title field; for an entry ending in `due_date`, its `msg` is shown below the date input. Both fields keep their values. Focus moves to the first field with a message (title before date). (AC-001.5)
3. A `422` with no entry for `title` or `due_date` is handled as F5. (AC-001.7)

### F5 The task cannot be saved

1. The person submits a valid task; the Task API cannot be reached, takes more than 5 seconds, or answers any status other than `201` and `422`. (AC-001.7)
2. The page shows "The task could not be saved. Try again." above the "Add task" button, with no field message; both fields keep their values; focus stays on the "Add task" button so the person can retry at once. (AC-001.7)
3. This is the same when the list could not be loaded (F1 step 4). (AC-001.6, AC-001.7)

## Screens

### S1 Start page

- **Route:** `/` (`app/page.tsx`, a Server Component that loads the tasks; the form is a small Client Component posting to a Server Action, so the browser never calls the Task API).
- **Purpose:** see every task and add a new one.
- **Criteria:** AC-001.1, AC-001.2, AC-001.3, AC-001.4, AC-001.5, AC-001.6, AC-001.7.
- **Reuses:** root layout with skip link, `SiteHeader`, `SiteFooter`; the `section`, `section-head`, `section-title`, `lead` and `btn btn-primary` classes and tokens of `app/globals.css`; `app/error.tsx` stays the boundary for unexpected render errors only (the Task API failures of AC-001.6 are shown inline, never through it). `FeatureCard`, the hero and the starter sections are removed from the page.

Elements in order:

1. `<main id="main-content">`
2. `h1` "Tasks".
3. Section "Task list" (labelled by a visually hidden `h2` "Task list"), one of:
   - an ordered list `<ol>`, one `<li>` per task: the title as plain text (long titles wrap, never truncated), then, when `due_date` is not null, "Due " followed by `<time dateTime="YYYY-MM-DD">YYYY-MM-DD</time>`; nothing else for a task without a date;
   - the text "No tasks yet.";
   - the text "Tasks could not be loaded. Try again later."
4. Section "Add a task" (`h2` "Add a task") holding the form:
   1. label "Title", text input `name="title"`; below it the field message slot.
   2. label "Due date (optional)", `<input type="date" name="due_date">`; below it the field message slot.
   3. the form message slot ("The task could not be saved. Try again.").
   4. button "Add task" (`btn btn-primary`, `type="submit"`).
   5. a visually hidden polite status region for "Task added.".

The title input has neither `required` nor `maxLength`: either would let the browser block or cut the input before the page can show "Enter a title of 1 to 200 characters." (AC-001.4).

```
+---------------------------------------------------------+
| [T] taskboard29-web               Health  Ready  Metrics |
+---------------------------------------------------------+
|  Tasks                                          (h1)     |
|                                                          |
|  1. Buy milk                          Due 2026-12-01     |
|  2. Call the plumber                                     |
|  3. Write report                      Due 2026-11-20     |
|                                                          |
|  Add a task                                     (h2)     |
|  Title                                                   |
|  [______________________________________________]        |
|  ! Enter a title of 1 to 200 characters.   (when invalid)|
|  Due date (optional)                                     |
|  [ yyyy-mm-dd  v ]                                       |
|  ! The task could not be saved. Try again. (when failed) |
|  [ Add task ]                                            |
+---------------------------------------------------------+
| taskboard29-web        Built with Next.js and ...        |
+---------------------------------------------------------+
```

On narrow screens the due date wraps below the title in the same list item.

## States

### S1 Start page: list area

| State | When | What the person reads |
|---|---|---|
| Loading | the server is waiting for `GET /tasks` (up to 5 seconds) | the page is rendered on the server and arrives with the list, so no in-page loading text is shown; the browser's own loading indicator applies (AC-001.1) |
| Success | `200` with tasks | the ordered task list: titles, and "Due YYYY-MM-DD" only for tasks with a date (AC-001.1) |
| Empty | `200` with `[]` | "No tasks yet." (AC-001.2) |
| Error | no answer, over 5 seconds, or not `200` with a JSON array | "Tasks could not be loaded. Try again later." and no list (AC-001.6) |

### S1 Start page: form

| State | When | What the person reads |
|---|---|---|
| Empty | page opened | the empty "Title" field, the empty "Due date (optional)" input, the "Add task" button (AC-001.2) |
| Loading | after submit, until the answer | button text "Adding…", button disabled, fields keep their values (AC-001.3) |
| Success | `201` | the new task as the last list item, the title field empty with focus, the date input empty, status "Task added." for screen readers (AC-001.3) |
| Error: invalid title | empty, whitespace-only or over 200 characters; nothing sent | "Enter a title of 1 to 200 characters." below the title field; values kept (AC-001.4) |
| Error: API field messages | `422` with entries for `title` and/or `due_date` | each entry's `msg` below its field; values kept (AC-001.5) |
| Error: not saved | unreachable, over 5 seconds, any status but `201`/`422`, or a `422` with no placeable entry | "The task could not be saved. Try again." above the button, no field message; values kept (AC-001.7) |

A submit clears every earlier message before it shows the new result. When the list area is in its error state, a `201` keeps "Tasks could not be loaded. Try again later." (no list is invented from one task) and the person reads "Task added." in the status region (AC-001.6, AC-001.3).

## Accessibility

- **Headings:** one `h1` "Tasks"; `h2` "Task list" (visually hidden) and `h2` "Add a task". No levels are skipped.
- **Landmarks:** the layout's header, `nav aria-label="Primary"`, footer; the page's `<main id="main-content">`, the target of the existing "Skip to content" link.
- **Keyboard order:** Skip to content, brand link, Health, Ready, Metrics, Title, Due date (optional), Add task, then the footer. List items are not focusable. Enter in either field submits the form.
- **Labels:** each input has a visible `<label for>`: "Title", "Due date (optional)". The button's accessible name is "Add task" (also while it reads "Adding…", via its text; it carries `aria-disabled`/`disabled` during the request).
- **Field messages:** each sits in an element with an id, referenced by its input's `aria-describedby`; the input gets `aria-invalid="true"` while its message is shown and loses it on the next submit.
- **Focus after each action:**
  - `201`: focus to the empty title field (AC-001.3).
  - invalid title: focus to the title field (AC-001.4).
  - `422` with field entries: focus to the first field with a message, title before date (AC-001.5).
  - not saved: focus stays on "Add task" (AC-001.7).
  - page load: no focus is moved.
- **Announcements:** the form message "The task could not be saved. Try again." is in a `role="alert"` element; field messages are announced through the focused field's description; "Task added." is in a `role="status"` (polite) region. The load error "Tasks could not be loaded. Try again later." is plain text in the list section, read in page order.
- **Colour-independent messages:** every error is shown as text, with a "!" icon marked `aria-hidden="true"` and the invalid field's border made thicker, not only red; messages meet 4.5:1 contrast in the light and dark themes of `app/globals.css`.
- **Dates:** the due date is rendered as text `YYYY-MM-DD` inside `<time dateTime="YYYY-MM-DD">`, preceded by the word "Due", so it does not rely on layout to be understood.
- **Motion:** the new list item appears without animation beyond what `prefers-reduced-motion` allows.
