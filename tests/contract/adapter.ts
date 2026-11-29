// Project-owned: wires the contract check (tests/contract.test.ts) to the task form (spec 110).
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { vi } from "vitest";

import { TaskForm } from "@/app/_components/task-form";
import type { ContractAdapter } from "@/lib/contract/engine";
import { validateTaskInput } from "@/lib/tasks";

function shown(id: string): string | undefined {
  const text = document.getElementById(id)?.textContent?.replace(/^!/, "").trim();
  return text ? text : undefined;
}

export const adapter: ContractAdapter = {
  base: () => ({ title: "Buy milk", due_date: null }),
  validate: (_endpoint, body) => {
    const errors = validateTaskInput(body);
    return Object.fromEntries(Object.entries(errors).filter(([, message]) => message !== undefined)) as Record<
      string,
      string
    >;
  },
  showResponse: async (_endpoint, response) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify(response.body), {
            status: response.status,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );
    try {
      render(createElement(TaskForm, { onCreated: () => {} }));
      fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Buy milk" } });
      fireEvent.click(screen.getByRole("button", { name: "Add task" }));
      await waitFor(() => {
        if ((screen.getByRole("button") as HTMLButtonElement).disabled) throw new Error("still pending");
        if (!screen.queryByRole("alert") && !shown("task-title-error") && !shown("task-due-date-error")) {
          throw new Error("no result yet");
        }
      });
      const fields: Record<string, string> = {};
      const title = shown("task-title-error");
      const dueDate = shown("task-due-date-error");
      if (title) fields.title = title;
      if (dueDate) fields.due_date = dueDate;
      const form = screen.queryByRole("alert")?.textContent?.replace(/^!/, "").trim();
      return form ? { fields, form } : { fields };
    } finally {
      cleanup();
      vi.unstubAllGlobals();
    }
  },
};
