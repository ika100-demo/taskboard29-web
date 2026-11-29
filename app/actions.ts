"use server";

import { createTask } from "@/lib/task-api";
import { SAVE_ERROR, validateTaskInput } from "@/lib/tasks";
import type { FieldErrors, Task } from "@/lib/tasks";

export interface TaskFormValues {
  title: string;
  due_date: string;
}

export type TaskFormState =
  | { status: "idle"; values: TaskFormValues }
  | { status: "created"; task: Task; values: { title: ""; due_date: "" } }
  | { status: "invalid"; fields: FieldErrors; values: TaskFormValues }
  | { status: "failed"; form: typeof SAVE_ERROR; values: TaskFormValues };

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

export async function createTaskAction(_prev: TaskFormState, formData: FormData): Promise<TaskFormState> {
  const values: TaskFormValues = { title: text(formData, "title"), due_date: text(formData, "due_date") };
  const fields = validateTaskInput({ title: values.title });
  if (Object.keys(fields).length > 0) return { status: "invalid", fields, values };

  const result = await createTask({ title: values.title, due_date: values.due_date || null });
  if (result.kind === "created") {
    return { status: "created", task: result.task, values: { title: "", due_date: "" } };
  }
  if (result.kind === "invalid") return { status: "invalid", fields: result.fields, values };
  return { status: "failed", form: SAVE_ERROR, values };
}
