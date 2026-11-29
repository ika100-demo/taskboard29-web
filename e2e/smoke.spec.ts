import { expect, test } from "@playwright/test";

test.skip(!process.env.SMOKE_BASE_URL, "SMOKE_BASE_URL not set");

// Read-only, so it runs in every environment. A smoke test that creates or changes data also carries
// @writes in its title (or { tag: "@writes" }) and then runs only in dev (#474).

test("the root page loads at the base URL @smoke", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();

  // The list section shows a list or the empty text, never the load error (broken API wiring).
  const section = page.getByRole("region", { name: "Task list" });
  await expect(section.getByRole("list").or(section.getByText("No tasks yet."))).toBeVisible();
  await expect(page.getByText("Tasks could not be loaded. Try again later.")).toHaveCount(0);
});

test("creating a task appends it to the list @smoke @writes", async ({ page }) => {
  const title = `smoke-${crypto.randomUUID()}`;
  await page.goto("/");

  await page.getByLabel("Title").fill(title);
  await page.getByRole("button", { name: "Add task" }).click();

  const section = page.getByRole("region", { name: "Task list" });
  await expect(section.getByRole("listitem").last()).toContainText(title);
  await expect(page.getByLabel("Title")).toHaveValue("");
});
