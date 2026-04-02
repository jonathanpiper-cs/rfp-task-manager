"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createTask } from "@/app/actions/tasks";
import type { AssigneeProfileOption, SelectedAssignee } from "@/components/TaskAssigneePicker";
import { assigneeChipClass, assigneeChipRemoveClass } from "@/lib/ui/assigneeChip";

function displayLabel(p: AssigneeProfileOption): string {
  const n = p.fullName?.trim();
  return n || p.email;
}

type ParentOption = { id: string; label: string };

export function CreateTaskForm({
  rfpId,
  profiles,
  parentOptions,
  defaultDeadlineLocal,
}: {
  rfpId: string;
  profiles: AssigneeProfileOption[];
  parentOptions: ParentOption[];
  defaultDeadlineLocal: string;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<SelectedAssignee[]>([]);
  const [query, setQuery] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedIds = useMemo(() => new Set(draft.map((d) => d.id)), [draft]);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length === 0) return [];
    return profiles
      .filter((p) => !selectedIds.has(p.id))
      .filter((p) => {
        const name = (p.fullName ?? "").toLowerCase();
        const email = p.email.toLowerCase();
        return name.includes(q) || email.includes(q);
      })
      .slice(0, 12);
  }, [profiles, query, selectedIds]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, suggestions.length]);

  useEffect(() => {
    function onPointerDown(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) {
        setListOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  const addPerson = useCallback((p: AssigneeProfileOption) => {
    setDraft((prev) => {
      if (prev.some((x) => x.id === p.id)) return prev;
      return [...prev, { id: p.id, label: displayLabel(p) }];
    });
    setQuery("");
    setListOpen(false);
    inputRef.current?.focus();
  }, []);

  const removePerson = useCallback((id: string) => {
    setDraft((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!listOpen && (e.key === "ArrowDown" || e.key === "Enter") && query.trim().length > 0) {
      setListOpen(true);
      return;
    }
    if (!listOpen || suggestions.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const p = suggestions[activeIndex];
      if (p) addPerson(p);
    } else if (e.key === "Escape") {
      setListOpen(false);
    }
  };

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const fd = new FormData(e.currentTarget);
    fd.set("assignee_ids", JSON.stringify(draft.map((d) => d.id)));
    try {
      await createTask(fd);
      setDraft([]);
      setQuery("");
      e.currentTarget.reset();
      const deadlineInput = e.currentTarget.querySelector<HTMLInputElement>('input[name="deadline"]');
      if (deadlineInput) deadlineInput.value = defaultDeadlineLocal;
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create task");
    } finally {
      setPending(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={onSubmit} className="mt-4 grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="rfp_id" value={rfpId} />
      <div className="sm:col-span-2">
        <label htmlFor="parent_task_id" className="block text-sm font-medium">
          Parent task (optional)
        </label>
        <select
          id="parent_task_id"
          name="parent_task_id"
          className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
        >
          <option value="">— Top level —</option>
          {parentOptions.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="task_title" className="block text-sm font-medium">
          Title
        </label>
        <input
          id="task_title"
          name="title"
          required
          className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
        />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="task_deadline" className="block text-sm font-medium">
          Deadline (must be on/before RFP deadline)
        </label>
        <input
          id="task_deadline"
          name="deadline"
          type="datetime-local"
          required
          defaultValue={defaultDeadlineLocal}
          className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
        />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="task_notes" className="block text-sm font-medium">
          Notes
        </label>
        <textarea
          id="task_notes"
          name="notes"
          rows={2}
          className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
        />
      </div>

      <div ref={containerRef} className="sm:col-span-2 space-y-3">
        <div>
          <label htmlFor={listId + "-input"} className="text-sm font-medium text-[var(--foreground)]">
            Assignees (optional)
          </label>
          <p id={listId + "-hint"} className="mt-0.5 text-xs text-[var(--muted)]">
            Search by name or email; assignees are saved when you create the task.
          </p>
          <div className="relative mt-2">
            <input
              ref={inputRef}
              id={listId + "-input"}
              type="text"
              role="combobox"
              aria-expanded={listOpen}
              aria-controls={listId + "-listbox"}
              aria-autocomplete="list"
              aria-describedby={listId + "-hint"}
              autoComplete="off"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setListOpen(true);
              }}
              onFocus={() => query.trim().length > 0 && setListOpen(true)}
              onKeyDown={onKeyDown}
              placeholder="Search by name or email…"
              className="w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm text-[var(--foreground)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            />
            {listOpen && query.trim().length > 0 ? (
              <ul
                id={listId + "-listbox"}
                role="listbox"
                className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-[var(--border)] bg-[var(--background)] py-1 shadow-lg"
              >
                {suggestions.length === 0 ? (
                  <li className="px-3 py-2 text-sm text-[var(--muted)]" role="presentation">
                    No matches.
                  </li>
                ) : (
                  suggestions.map((p, i) => (
                    <li key={p.id} role="presentation">
                      <button
                        type="button"
                        role="option"
                        aria-selected={i === activeIndex}
                        className={`flex w-full flex-col items-start px-3 py-2 text-left text-sm hover:bg-[var(--surface)] focus-visible:bg-[var(--surface)] focus-visible:outline-none ${
                          i === activeIndex ? "bg-[var(--surface)]" : ""
                        }`}
                        onMouseEnter={() => setActiveIndex(i)}
                        onClick={() => addPerson(p)}
                      >
                        <span className="font-medium text-[var(--foreground)]">{displayLabel(p)}</span>
                        <span className="text-xs text-[var(--muted)]">{p.email}</span>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            ) : null}
          </div>
        </div>
        {draft.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {draft.map((s) => (
              <li key={s.id}>
                <span className={assigneeChipClass}>
                  <span>{s.label}</span>
                  <button
                    type="button"
                    className={assigneeChipRemoveClass}
                    aria-label={`Remove ${s.label}`}
                    onClick={() => removePerson(s.id)}
                  >
                    ×
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {error ? (
        <p className="sm:col-span-2 text-sm text-red-500" role="alert">
          {error}
        </p>
      ) : null}

      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
        >
          {pending ? "Adding…" : "Add task"}
        </button>
      </div>
    </form>
  );
}
