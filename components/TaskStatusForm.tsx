import { submitTaskStatusForm } from "@/app/actions/tasks";
import type { TaskStatus } from "@/lib/data/types";

const OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

export function TaskStatusForm({
  taskId,
  current,
  disabled,
}: {
  taskId: string;
  current: TaskStatus;
  disabled?: boolean;
}) {
  return (
    <form action={submitTaskStatusForm} className="inline-flex items-center gap-2">
      <input type="hidden" name="task_id" value={taskId} />
      <label htmlFor={`status-${taskId}`} className="sr-only">
        Task status
      </label>
      <select
        id={`status-${taskId}`}
        name="status"
        defaultValue={current}
        disabled={disabled}
        className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--foreground)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50"
      >
        {OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <button
        type="submit"
        className="min-h-11 rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50"
        disabled={disabled}
      >
        Save
      </button>
    </form>
  );
}
