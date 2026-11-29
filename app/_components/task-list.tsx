import { LOAD_ERROR, type Task } from "@/lib/tasks";
import styles from "./task-list.module.css";

export type TaskListProps = {
  /** null when the tasks could not be loaded. */
  tasks: Task[] | null;
};

export function TaskList({ tasks }: TaskListProps) {
  return (
    <section aria-labelledby="task-list-title" className={styles.section}>
      <h2 id="task-list-title" className={styles.visuallyHidden}>
        Task list
      </h2>
      {tasks === null ? (
        <p className={styles.message}>{LOAD_ERROR}</p>
      ) : tasks.length === 0 ? (
        <p className={styles.message}>No tasks yet.</p>
      ) : (
        <ol className={styles.list}>
          {tasks.map((task) => (
            <li key={task.id} className={styles.item}>
              <span className={styles.title}>{task.title}</span>
              {task.due_date !== null && (
                <span className={styles.due}>
                  Due <time dateTime={task.due_date}>{task.due_date}</time>
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
