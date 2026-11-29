import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import HomePage from "@/app/page";

const API = "http://task-api.test";
const TITLE_MESSAGE = "Enter a title of 1 to 200 characters.";
const LOAD_ERROR = "Tasks could not be loaded. Try again later.";
const SAVE_ERROR = "The task could not be saved. Try again.";

interface Task {
  id: string;
  title: string;
  due_date: string | null;
}

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** A fetch that never settles by itself but rejects when its signal aborts. */
const hanging: Handler = (_url, init) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
  });

let calls: { url: string; method: string; body: unknown }[];

function stubApi(onGet: Handler, onPost: Handler = () => json({}, 500)) {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: unknown, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
      const method = (init?.method ?? "GET").toUpperCase();
      let body: unknown = undefined;
      if (typeof init?.body === "string") body = JSON.parse(init.body);
      calls.push({ url, method, body });
      return Promise.resolve(method === "POST" ? onPost(url, init) : onGet(url, init));
    }),
  );
}

const posts = () => calls.filter((c) => c.method === "POST");

async function openPage() {
  render(await HomePage());
}

const titleInput = () => screen.getByLabelText("Title");
const dateInput = () => screen.getByLabelText("Due date (optional)");
const submit = () => fireEvent.click(screen.getByRole("button", { name: /^(Add task|Adding)/ }));
const itemTexts = () => screen.queryAllByRole("listitem").map((li) => li.textContent ?? "");

function fill(title: string, date?: string) {
  fireEvent.change(titleInput(), { target: { value: title } });
  if (date) fireEvent.change(dateInput(), { target: { value: date } });
}

// Returned order matches no natural sort: titles go W, B, C and ids go 2, 3, 1.
const tasks: Task[] = [
  { id: "2", title: "Write report", due_date: "2026-11-20" },
  { id: "3", title: "Buy milk", due_date: "2026-12-01" },
  { id: "1", title: "Call the plumber", due_date: null },
];
const plumber = tasks[2];

beforeEach(() => {
  vi.stubEnv("TASK_API_URL", API);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("start page: listing", () => {
  it("AC-001.1 lists every task in returned order with its due date as YYYY-MM-DD", async () => {
    stubApi(() => json(tasks));
    await openPage();

    expect(calls[0]).toMatchObject({ url: `${API}/tasks`, method: "GET" });
    const items = itemTexts();
    expect(items).toHaveLength(3);
    expect(items[0]).toContain("Write report");
    expect(items[0]).toContain("2026-11-20");
    expect(items[1]).toContain("Buy milk");
    expect(items[1]).toContain("2026-12-01");
    expect(items[2]).toContain("Call the plumber");
  });

  it("AC-001.1 shows no date for a task whose due_date is null", async () => {
    stubApi(() => json(tasks));
    await openPage();

    const second = screen.getAllByRole("listitem")[2];
    expect(second).toHaveTextContent("Call the plumber");
    expect(second.textContent).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(within(second).queryByText(/^Due/)).toBeNull();
  });

  it("AC-001.2 shows 'No tasks yet.' and the create form for an empty list", async () => {
    stubApi(() => json([]));
    await openPage();

    expect(screen.getByText("No tasks yet.")).toBeInTheDocument();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    expect(titleInput()).toBeInTheDocument();
    expect(dateInput()).toHaveAttribute("type", "date");
  });
});

describe("start page: load errors", () => {
  const expectLoadError = () => {
    expect(screen.getByText(LOAD_ERROR)).toBeInTheDocument();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    expect(screen.queryByText("No tasks yet.")).toBeNull();
  };

  it("AC-001.6 shows the load error when GET /tasks cannot be reached", async () => {
    stubApi(() => Promise.reject(new TypeError("fetch failed")) as unknown as Response);
    await openPage();
    expectLoadError();
  });

  it("AC-001.6 shows the load error when GET /tasks answers a non-200 status", async () => {
    stubApi(() => json(tasks, 503));
    await openPage();
    expectLoadError();
  });

  it("AC-001.6 shows the load error when GET /tasks answers 200 without a JSON array", async () => {
    stubApi(() => json({ tasks }));
    await openPage();
    expectLoadError();
  });

  it("AC-001.6 shows the load error when GET /tasks answers 200 with a non-JSON body", async () => {
    stubApi(() => new Response("<html>oops</html>", { status: 200 }));
    await openPage();
    expectLoadError();
  });

  it("AC-001.6 shows the load error when GET /tasks takes longer than 5 seconds", async () => {
    stubApi(hanging);
    vi.useFakeTimers();
    let settled = false;
    const pending = Promise.resolve(HomePage()).then((page) => {
      settled = true;
      return page;
    });
    await vi.advanceTimersByTimeAsync(4999);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const page = await pending;
    vi.useRealTimers();
    render(page);
    expectLoadError();
  });
});

describe("start page: creating a task", () => {
  it("AC-001.3 posts the title and due date and appends the returned task without a reload", async () => {
    // The returned task differs from what was typed, so only rendering the response passes.
    const created: Task = { id: "9", title: "Buy milk (saved)", due_date: "2026-12-25" };
    stubApi(
      () => json([plumber]),
      () => json(created, 201),
    );
    await openPage();

    fill("Buy milk", "2026-12-24");
    submit();

    await waitFor(() => expect(itemTexts()).toHaveLength(2));
    expect(posts()).toHaveLength(1);
    expect(posts()[0].url).toBe(`${API}/tasks`);
    expect(posts()[0].body).toEqual({ title: "Buy milk", due_date: "2026-12-24" });
    const items = itemTexts();
    expect(items).toHaveLength(2);
    expect(items[0]).toContain("Call the plumber");
    expect(items[1]).toContain("Buy milk (saved)");
    expect(items[1]).toContain("2026-12-25");
    expect(items[1]).not.toContain("2026-12-24");
    expect(titleInput()).toHaveValue("");
  });

  it("AC-001.3 posts due_date null when no date is picked and replaces 'No tasks yet.'", async () => {
    stubApi(
      () => json([]),
      () => json({ id: "9", title: "Buy milk (saved)", due_date: null }, 201),
    );
    await openPage();

    fill("Buy milk");
    submit();

    await waitFor(() => expect(itemTexts()).toHaveLength(1));
    expect(itemTexts()[0]).toContain("Buy milk (saved)");
    expect(posts()[0].body).toEqual({ title: "Buy milk", due_date: null });
    expect(screen.queryByText("No tasks yet.")).toBeNull();
    expect(titleInput()).toHaveValue("");
  });
});

describe("start page: title validation", () => {
  it.each([
    ["empty", ""],
    ["whitespace-only", "   "],
    ["201 characters", "x".repeat(201)],
  ])("AC-001.4 rejects a %s title, keeps values and sends nothing", async (_name, title) => {
    stubApi(() => json([]));
    await openPage();

    fill(title, "2026-12-24");
    submit();

    const message = await screen.findByText(TITLE_MESSAGE);
    expect(titleInput()).toHaveAccessibleDescription(TITLE_MESSAGE);
    expect(message).toBeInTheDocument();
    expect(titleInput()).toHaveValue(title);
    expect(dateInput()).toHaveValue("2026-12-24");
    expect(posts()).toHaveLength(0);
  });

  it("AC-001.4 accepts a title of exactly 200 characters", async () => {
    const title = "x".repeat(200);
    stubApi(
      () => json([]),
      () => json({ id: "9", title, due_date: null }, 201),
    );
    await openPage();

    fill(title);
    submit();

    await screen.findByText(title);
    expect(posts()).toHaveLength(1);
    expect(screen.queryByText(TITLE_MESSAGE)).toBeNull();
  });

  it("AC-001.4 counts Unicode code points: 200 astral characters are accepted", async () => {
    const title = "\u{1F600}".repeat(200);
    stubApi(
      () => json([]),
      () => json({ id: "9", title, due_date: null }, 201),
    );
    await openPage();

    fill(title);
    submit();

    await waitFor(() => expect(itemTexts()).toHaveLength(1));
    expect(posts()).toHaveLength(1);
    expect(posts()[0].body).toEqual({ title, due_date: null });
    expect(screen.queryByText(TITLE_MESSAGE)).toBeNull();
  });

  it("AC-001.4 counts Unicode code points: 201 astral characters are rejected", async () => {
    const title = "\u{1F600}".repeat(201);
    stubApi(() => json([]));
    await openPage();

    fill(title);
    submit();

    await screen.findByText(TITLE_MESSAGE);
    expect(titleInput()).toHaveValue(title);
    expect(posts()).toHaveLength(0);
  });
});

describe("start page: Task API validation answers", () => {
  it("AC-001.5 shows the title entry msg next to the title field and keeps values", async () => {
    stubApi(
      () => json([]),
      () => json({ detail: [{ loc: ["body", "title"], msg: "Title is already taken", type: "value_error" }] }, 422),
    );
    await openPage();

    fill("Buy milk", "2026-12-24");
    submit();

    await screen.findByText("Title is already taken");
    expect(titleInput()).toHaveAccessibleDescription("Title is already taken");
    expect(titleInput()).toHaveValue("Buy milk");
    expect(dateInput()).toHaveValue("2026-12-24");
    expect(screen.queryByText(SAVE_ERROR)).toBeNull();
  });

  it("AC-001.5 shows the due_date entry msg next to the date input", async () => {
    stubApi(
      () => json([]),
      () => json({ detail: [{ loc: ["body", "due_date"], msg: "Date rejected by the Task API", type: "value_error" }] }, 422),
    );
    await openPage();

    fill("Buy milk", "2020-01-01");
    submit();

    await screen.findByText("Date rejected by the Task API");
    expect(dateInput()).toHaveAccessibleDescription("Date rejected by the Task API");
    expect(titleInput()).toHaveValue("Buy milk");
    expect(dateInput()).toHaveValue("2020-01-01");
    expect(screen.queryByText(SAVE_ERROR)).toBeNull();
  });

  it("AC-001.5 accepts a plain string loc for title", async () => {
    stubApi(
      () => json([]),
      () => json({ detail: [{ loc: "title", msg: "Title is already taken", type: "value_error" }] }, 422),
    );
    await openPage();

    fill("Buy milk", "2026-12-24");
    submit();

    await screen.findByText("Title is already taken");
    expect(titleInput()).toHaveAccessibleDescription("Title is already taken");
    expect(titleInput()).toHaveValue("Buy milk");
    expect(screen.queryByText(SAVE_ERROR)).toBeNull();
  });

  it("AC-001.5 accepts a plain string loc for due_date", async () => {
    stubApi(
      () => json([]),
      () => json({ detail: [{ loc: "due_date", msg: "Date rejected by the Task API", type: "value_error" }] }, 422),
    );
    await openPage();

    fill("Buy milk", "2026-12-24");
    submit();

    await screen.findByText("Date rejected by the Task API");
    expect(dateInput()).toHaveAccessibleDescription("Date rejected by the Task API");
    expect(dateInput()).toHaveValue("2026-12-24");
    expect(screen.queryByText(SAVE_ERROR)).toBeNull();
  });
});

describe("start page: save errors", () => {
  const expectSaveError = async () => {
    await screen.findByText(SAVE_ERROR);
    expect(titleInput()).toHaveValue("Buy milk");
    expect(dateInput()).toHaveValue("2026-12-24");
    expect(titleInput()).not.toHaveAccessibleDescription(/\S/);
    expect(dateInput()).not.toHaveAccessibleDescription(/\S/);
    expect(screen.queryByText(TITLE_MESSAGE)).toBeNull();
  };

  it("AC-001.7 shows the save error when POST /tasks answers 503", async () => {
    stubApi(
      () => json([]),
      () => json({ error: "down" }, 503),
    );
    await openPage();
    fill("Buy milk", "2026-12-24");
    submit();
    await expectSaveError();
  });

  it("AC-001.7 shows the save error when POST /tasks cannot be reached", async () => {
    stubApi(
      () => json([]),
      () => Promise.reject(new TypeError("fetch failed")) as unknown as Response,
    );
    await openPage();
    fill("Buy milk", "2026-12-24");
    submit();
    await expectSaveError();
  });

  it("AC-001.7 shows the save error when POST /tasks takes longer than 5 seconds", async () => {
    stubApi(() => json([]), hanging);
    await openPage();
    fill("Buy milk", "2026-12-24");

    vi.useFakeTimers();
    submit();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4999);
    });
    expect(screen.queryByText(SAVE_ERROR)).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    vi.useRealTimers();

    await expectSaveError();
  });
});
