"use client";

import { useState } from "react";

import type { ListResult } from "@/lib/task-api";
import type { Task } from "@/lib/tasks";

import { TaskForm } from "./task-form";
import { TaskList } from "./task-list";

export type TaskBoardProps = {
  initial: ListResult;
};

export function TaskBoard({ initial }: TaskBoardProps) {
  const [tasks, setTasks] = useState<Task[] | null>(initial.ok ? initial.tasks : null);

  return (
    <>
      <TaskList tasks={tasks} />
      <TaskForm onCreated={(task) => setTasks((current) => (current === null ? null : [...current, task]))} />
    </>
  );
}
