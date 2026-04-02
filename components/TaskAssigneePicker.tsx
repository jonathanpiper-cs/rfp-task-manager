"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { setTaskAssignees } from "@/app/actions/tasks";
import { assigneeChipClass, assigneeChipRemoveClass } from "@/lib/ui/assigneeChip";

export type AssigneeProfileOption = {
  id: string;
  fullName: string | null;
  email: string;
};

export type SelectedAssignee = { id: string; label: string };

function displayLabel(p: AssigneeProfileOption): string {
  const n = p.fullName?.trim();
  return n || p.email;
}

export function TaskAssigneePicker({
  taskId,
  profiles,
  savedAssigneeIds,
}: {
  taskId: string;
  profiles: AssigneeProfileOption[];
  /** Already persisted on the task; excluded from search. Pending adds are merged on Assign. */
  savedAssigneeIds: string[];
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<SelectedAssignee[]>([]);
  const [query, setQuery] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  /** Latest draft for add/remove; save reads IDs synchronously before awaiting the server action. */
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const selectedIds = useMemo(
    () => new Set([...savedAssigneeIds, ...draft.map((d) => d.id)]),
    [savedAssigneeIds, draft],
  );

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length === 0) {
      return [];
    }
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
      if (savedAssigneeIds.includes(p.id) || prev.some((x) => x.id === p.id)) return prev;
      return [...prev, { id: p.id, label: displayLabel(p) }];
    });
    setQuery("");
    setListOpen(false);
    inputRef.current?.focus();
  }, [savedAssigneeIds]);

  const removePerson = useCallback((id: string) => {
    setDraft((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const hasPendingAdds = draft.length > 0;

  const onAssign = async () => {
    setError(null);
    const pending = draftRef.current.map((d) => d.id);
    const idsToSave = [...new Set([...savedAssigneeIds, ...pending])];
    setSaving(true);
    try {
      await setTaskAssignees(taskId, idsToSave);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save assignees");
    } finally {
      setSaving(false);
    }
  };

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

  return (
    <div ref={containerRef} className="space-y-3">
      <div>
        <label htmlFor={listId + "-input"} className="text-sm font-medium text-[var(--foreground)]">
          Add assignees
        </label>
        <p id={listId + "-hint"} className="mt-0.5 text-xs text-[var(--muted)]">
          Type a name or email, pick from the list, then press <strong>Assign</strong> to save and notify.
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
              ref={listRef}
              id={listId + "-listbox"}
              role="listbox"
              className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-[var(--border)] bg-[var(--background)] py-1 shadow-lg"
            >
              {suggestions.length === 0 ? (
                <li className="px-3 py-2 text-sm text-[var(--muted)]" role="presentation">
                  No matches. Try another spelling.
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

      {hasPendingAdds ? (
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
            To add ({draft.length})
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {draft.map((s) => (
              <li key={s.id}>
                <span className={assigneeChipClass}>
                  <span>{s.label}</span>
                  <button
                    type="button"
                    className={assigneeChipRemoveClass}
                    aria-label={`Remove ${s.label} from pending assignees`}
                    onClick={() => removePerson(s.id)}
                  >
                    ×
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {error ? (
        <p className="text-sm text-red-500" role="alert">
          {error}
        </p>
      ) : null}

      <button
        type="button"
        disabled={saving || !hasPendingAdds}
        onClick={onAssign}
        className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] transition-colors"
      >
        {saving ? "Saving…" : "Assign"}
      </button>
    </div>
  );
}
