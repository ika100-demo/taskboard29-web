export interface Task {
  id: string;
  title: string;
  due_date: string | null;
}

export const TITLE_MESSAGE = "Enter a title of 1 to 200 characters.";
export const LOAD_ERROR = "Tasks could not be loaded. Try again later.";
export const SAVE_ERROR = "The task could not be saved. Try again.";

export type FieldErrors = Partial<Record<"title" | "due_date", string>>;

const MAX_TITLE_LENGTH = 200;

/** {} when valid. The title is checked as entered, never trimmed; length counts code points. */
export function validateTaskInput(body: Record<string, unknown>): FieldErrors {
  const title = body.title;
  if (
    typeof title !== "string" ||
    title.trim() === "" ||
    [...title].length > MAX_TITLE_LENGTH
  ) {
    return { title: TITLE_MESSAGE };
  }
  return {};
}

/** true for a plain object with string id, string title, due_date string or null. */
export function isTask(value: unknown): value is Task {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.title === "string" &&
    (typeof v.due_date === "string" || v.due_date === null)
  );
}
