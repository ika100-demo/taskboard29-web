import { listTasks } from "@/lib/task-api";

import { TaskBoard } from "./_components/task-board";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  return (
    <main id="main-content">
      <h1>Tasks</h1>
      <TaskBoard initial={await listTasks()} />
    </main>
  );
}
