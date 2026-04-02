"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { saveTaskTemplate } from "@/app/actions/task-templates";
import type { AssigneeProfileOption } from "@/components/TaskAssigneePicker";

export type TemplateStepDraft = {
  clientId: string;
  parentClientId: string | null;
  title: string;
  notes: string;
  sortOrder: number;
  deadlineAnchor: "rfp_deadline" | "rfp_created_at";
  offsetDays: number;
  assigneeIds: string[];
};

function newStep(parentClientId: string | null, sortOrder: number): TemplateStepDraft {
  return {
    clientId: crypto.randomUUID(),
    parentClientId,
    title: "",
    notes: "",
    sortOrder,
    deadlineAnchor: "rfp_deadline",
    offsetDays: 0,
    assigneeIds: [],
  };
}

export function TaskTemplateEditor({
  templateId,
  initialName,
  initialDescription,
  initialSteps,
  profiles,
}: {
  templateId: string | null;
  initialName: string;
  initialDescription: string;
  initialSteps: TemplateStepDraft[];
  profiles: AssigneeProfileOption[];
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);
  const [steps, setSteps] = useState<TemplateStepDraft[]>(() =>
    initialSteps.length > 0 ? initialSteps : [newStep(null, 0)],
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parentOptions = useMemo(() => {
    return steps.map((s) => ({
      clientId: s.clientId,
      label: s.title.trim() || `Step ${s.clientId.slice(0, 8)}…`,
    }));
  }, [steps]);

  const addRoot = useCallback(() => {
    setSteps((prev) => [...prev, newStep(null, prev.length)]);
  }, []);

  const addChild = useCallback((parentClientId: string) => {
    setSteps((prev) => [...prev, newStep(parentClientId, prev.length)]);
  }, []);

  const removeStep = useCallback((clientId: string) => {
    setSteps((prev) => {
      const next = prev.filter((s) => s.clientId !== clientId);
      return next.map((s, i) => ({
        ...s,
        parentClientId: s.parentClientId === clientId ? null : s.parentClientId,
        sortOrder: i,
      }));
    });
  }, []);

  const updateStep = useCallback((clientId: string, patch: Partial<TemplateStepDraft>) => {
    setSteps((prev) => prev.map((s) => (s.clientId === clientId ? { ...s, ...patch } : s)));
  }, []);

  const toggleAssignee = useCallback((stepId: string, userId: string) => {
    setSteps((prev) =>
      prev.map((s) => {
        if (s.clientId !== stepId) return s;
        const has = s.assigneeIds.includes(userId);
        return {
          ...s,
          assigneeIds: has ? s.assigneeIds.filter((id) => id !== userId) : [...s.assigneeIds, userId],
        };
      }),
    );
  }, []);

  async function onSave() {
    setError(null);
    setSaving(true);
    try {
      const payload = {
        templateId,
        name: name.trim(),
        description: description.trim() || null,
        steps: steps.map((s, i) => ({
          ...s,
          sortOrder: i,
          title: s.title.trim(),
          notes: s.notes.trim() || null,
        })),
      };
      if (!payload.name) throw new Error("Name is required");
      for (const s of payload.steps) {
        if (!s.title) throw new Error("Each step needs a title");
      }
      const { id } = await saveTaskTemplate(JSON.stringify(payload));
      router.refresh();
      if (!templateId) {
        router.replace(`/admin/task-templates/${id}`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="tpl-name" className="block text-sm font-medium">
            Template name
          </label>
          <input
            id="tpl-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
          />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="tpl-desc" className="block text-sm font-medium">
            Description
          </label>
          <textarea
            id="tpl-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={addRoot}
          className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-medium hover:bg-[var(--surface)] active:bg-[var(--border)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] transition-colors"
        >
          Add root step
        </button>
      </div>

      <ul className="space-y-4">
        {steps.map((s) => (
          <li
            key={s.clientId}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)]/40 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">Step</span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => addChild(s.clientId)}
                  className="rounded text-xs font-medium text-[var(--accent)] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
                >
                  Add child under this step
                </button>
                <button
                  type="button"
                  onClick={() => removeStep(s.clientId)}
                  className="rounded text-xs font-medium text-red-500 hover:text-red-400 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
                >
                  Remove
                </button>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium">Title</label>
              <input
                value={s.title}
                onChange={(e) => updateStep(s.clientId, { title: e.target.value })}
                className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium">Notes</label>
              <textarea
                value={s.notes}
                onChange={(e) => updateStep(s.clientId, { notes: e.target.value })}
                rows={2}
                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium">Parent step</label>
                <select
                  value={s.parentClientId ?? ""}
                  onChange={(e) =>
                    updateStep(s.clientId, {
                      parentClientId: e.target.value === "" ? null : e.target.value,
                    })
                  }
                  className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                >
                  <option value="">— Top level —</option>
                  {parentOptions
                    .filter((p) => p.clientId !== s.clientId)
                    .map((p) => (
                      <option key={p.clientId} value={p.clientId}>
                        {p.label}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium">Deadline anchor</label>
                <select
                  value={s.deadlineAnchor}
                  onChange={(e) =>
                    updateStep(s.clientId, {
                      deadlineAnchor: e.target.value as TemplateStepDraft["deadlineAnchor"],
                    })
                  }
                  className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                >
                  <option value="rfp_deadline">RFP deadline</option>
                  <option value="rfp_created_at">RFP creation time</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium">
                Offset (days; negative = before anchor)
              </label>
              <input
                type="number"
                value={s.offsetDays}
                onChange={(e) => updateStep(s.clientId, { offsetDays: Number(e.target.value) || 0 })}
                className="mt-1 w-full max-w-xs min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
              />
            </div>
            <fieldset>
              <legend className="text-sm font-medium">Default assignees</legend>
              <ul className="mt-2 grid max-h-40 gap-2 overflow-auto sm:grid-cols-2">
                {profiles.map((p) => {
                  const label = p.fullName?.trim() || p.email;
                  const checked = s.assigneeIds.includes(p.id);
                  return (
                    <li key={p.id} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        id={`${s.clientId}-${p.id}`}
                        checked={checked}
                        onChange={() => toggleAssignee(s.clientId, p.id)}
                        className="h-4 w-4"
                      />
                      <label htmlFor={`${s.clientId}-${p.id}`} className="text-sm">
                        {label}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          </li>
        ))}
      </ul>

      {error ? (
        <p className="text-sm text-red-500" role="alert">
          {error}
        </p>
      ) : null}

      <button
        type="button"
        disabled={saving}
        onClick={onSave}
        className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] transition-colors"
      >
        {saving ? "Saving…" : "Save template"}
      </button>
    </div>
  );
}
