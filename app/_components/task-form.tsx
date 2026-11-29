"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import type { ReactElement } from "react";

import { createTaskAction } from "@/app/actions";
import type { TaskFormState } from "@/app/actions";
import { validateTaskInput } from "@/lib/tasks";
import type { Task } from "@/lib/tasks";

import styles from "./task-form.module.css";

export const initialTaskFormState: TaskFormState = { status: "idle", values: { title: "", due_date: "" } };

export interface TaskFormProps {
  onCreated: (task: Task) => void;
  action?: (prev: TaskFormState, formData: FormData) => Promise<TaskFormState>;
}

function Message({ id, text }: { id: string; text?: string }): ReactElement {
  return (
    <p id={id} className={styles.message}>
      {text ? (
        <>
          <span aria-hidden="true" className={styles.icon}>
            !
          </span>
          <span>{text}</span>
        </>
      ) : null}
    </p>
  );
}

export function TaskForm({ onCreated, action = createTaskAction }: TaskFormProps): ReactElement {
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const titleRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const handled = useRef<TaskFormState>(initialTaskFormState);

  const [state, formAction, pending] = useActionState(
    async (prev: TaskFormState, formData: FormData): Promise<TaskFormState> => {
      const values = {
        title: typeof formData.get("title") === "string" ? (formData.get("title") as string) : "",
        due_date: typeof formData.get("due_date") === "string" ? (formData.get("due_date") as string) : "",
      };
      const fields = validateTaskInput({ title: values.title });
      if (Object.keys(fields).length > 0) return { status: "invalid", fields, values };
      const result = await action(prev, formData);
      if (result.status === "created") {
        setTitle("");
        setDueDate("");
      }
      return result;
    },
    initialTaskFormState,
  );

  useEffect(() => {
    if (handled.current === state) return;
    handled.current = state;
    if (state.status === "created") {
      titleRef.current?.focus();
      onCreated(state.task);
    } else if (state.status === "invalid") {
      (state.fields.title ? titleRef : dateRef).current?.focus();
    } else if (state.status === "failed") {
      buttonRef.current?.focus();
    }
  }, [state, onCreated]);

  const fields = !pending && state.status === "invalid" ? state.fields : {};
  const formMessage = !pending && state.status === "failed" ? state.form : undefined;
  const added = !pending && state.status === "created" ? "Task added." : "";

  return (
    <section aria-labelledby="add-task-title" className="section">
      <h2 id="add-task-title" className="section-title">
        Add a task
      </h2>
      <form action={formAction} className={styles.form} noValidate>
        <div className={styles.field}>
          <label htmlFor="task-title" className={styles.label}>
            Title
          </label>
          <input
            id="task-title"
            name="title"
            ref={titleRef}
            className={styles.input}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            aria-describedby="task-title-error"
            aria-invalid={fields.title ? true : undefined}
          />
          <Message id="task-title-error" text={fields.title} />
        </div>
        <div className={styles.field}>
          <label htmlFor="task-due-date" className={styles.label}>
            Due date (optional)
          </label>
          <input
            id="task-due-date"
            name="due_date"
            type="date"
            ref={dateRef}
            className={styles.input}
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
            aria-describedby="task-due-date-error"
            aria-invalid={fields.due_date ? true : undefined}
          />
          <Message id="task-due-date-error" text={fields.due_date} />
        </div>
        {formMessage ? (
          <p role="alert" className={styles.message}>
            <span aria-hidden="true" className={styles.icon}>
              !
            </span>
            <span>{formMessage}</span>
          </p>
        ) : null}
        <div>
          <button ref={buttonRef} type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? "Adding…" : "Add task"}
          </button>
        </div>
        <p role="status" className={styles.visuallyHidden}>
          {added}
        </p>
      </form>
    </section>
  );
}
