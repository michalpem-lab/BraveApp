import { useState, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { ErrorNote, Field, inputClass } from "@/components/project/ui";
import { CATEGORIES, CATEGORY_LABELS, type Category } from "@/lib/domain";
import { activeMembers } from "@/lib/format";
import { createGoalSchema } from "@/lib/schemas";
import type { CategoryTarget, Member } from "@/types";

export type { CategoryTarget };

export interface GoalFormValues {
  category: Category;
  title: string;
  description: string;
  successMetric: string;
  targetDate: string | null;
  ownerId: string | null;
}

interface Props {
  members: Member[];
  targets: Record<Category, CategoryTarget>;
  initial?: GoalFormValues;
  submitLabel: string;
  onSubmit: (values: GoalFormValues) => Promise<void>;
  onCancel?: () => void;
}

const EMPTY: GoalFormValues = {
  category: "quality",
  title: "",
  description: "",
  successMetric: "",
  targetDate: null,
  ownerId: null,
};

export function GoalForm({ members, targets, initial = EMPTY, submitLabel, onSubmit, onCancel }: Props) {
  const [values, setValues] = useState<GoalFormValues>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const target = targets[values.category];

  function set<K extends keyof GoalFormValues>(key: K, value: GoalFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = createGoalSchema.safeParse(values);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid input");
      return;
    }
    setPending(true);
    setError(null);
    try {
      await onSubmit(parsed.data);
      if (initial === EMPTY) setValues(EMPTY);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the goal");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Category" htmlFor="goal-category">
          <select
            id="goal-category"
            className={inputClass}
            value={values.category}
            onChange={(e) => {
              set("category", e.target.value as Category);
            }}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Owner" htmlFor="goal-owner">
          <select
            id="goal-owner"
            className={inputClass}
            value={values.ownerId ?? ""}
            onChange={(e) => {
              set("ownerId", e.target.value || null);
            }}
          >
            <option value="">Unassigned</option>
            {activeMembers(members).map((m) => (
              <option key={m.id} value={m.id}>
                {m.display_name}
                {m.user_id === null ? " (not joined yet)" : ""}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <p className="rounded-md bg-indigo-50 px-3 py-2 text-sm text-indigo-900">
        {CATEGORY_LABELS[values.category]}: level {target.current ?? "?"} → {target.target ?? "?"}
        {target.description && <span className="block text-indigo-800/80">Target: {target.description}</span>}
      </p>

      <Field label="Goal (specific and achievable)" htmlFor="goal-title">
        <input
          id="goal-title"
          className={inputClass}
          value={values.title}
          maxLength={200}
          placeholder="Implement automated quality checks for 100% of PRs"
          onChange={(e) => {
            set("title", e.target.value);
          }}
        />
      </Field>
      <Field label="How we measure success" htmlFor="goal-metric">
        <input
          id="goal-metric"
          className={inputClass}
          value={values.successMetric}
          maxLength={500}
          placeholder="Share of repositories with CI quality gates"
          onChange={(e) => {
            set("successMetric", e.target.value);
          }}
        />
      </Field>
      <div className="grid gap-4 md:grid-cols-[1fr_12rem]">
        <Field label="Details (relevance, approach)" htmlFor="goal-description">
          <textarea
            id="goal-description"
            className={inputClass}
            rows={3}
            value={values.description}
            maxLength={4000}
            onChange={(e) => {
              set("description", e.target.value);
            }}
          />
        </Field>
        <Field label="Due date" htmlFor="goal-date">
          <input
            id="goal-date"
            type="date"
            className={inputClass}
            value={values.targetDate ?? ""}
            onChange={(e) => {
              set("targetDate", e.target.value || null);
            }}
          />
        </Field>
      </div>
      <ErrorNote message={error} />
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
