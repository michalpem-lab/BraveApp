import { useState } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLiveResource } from "@/components/hooks/useLiveResource";
import { GoalForm, type CategoryTarget, type GoalFormValues } from "@/components/project/GoalForm";
import { ErrorNote, MANAGER_ONLY_HINT, ProgressBar, StatusBadge } from "@/components/project/ui";
import { apiFetch } from "@/lib/client-api";
import { CATEGORY_LABELS, type Category } from "@/lib/domain";
import { formatProgress, ownerName, progressPercent } from "@/lib/format";
import type { GoalWithProgress, Member } from "@/types";

interface Props {
  projectId: string;
  isManager: boolean;
  members: Member[];
  targets: Record<Category, CategoryTarget>;
  initialGoals: GoalWithProgress[];
}

export default function GoalsBoard({ projectId, isManager, members, targets, initialGoals }: Props) {
  const url = `/api/projects/${projectId}/goals`;
  const goals = useLiveResource(url, initialGoals, projectId, ["goals", "goal_progress_updates"]);
  const [showForm, setShowForm] = useState(initialGoals.length === 0);
  const [error, setError] = useState<string | null>(null);

  async function create(values: GoalFormValues) {
    await apiFetch(url, { method: "POST", body: values });
    await goals.refresh();
    setShowForm(false);
  }

  async function move(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= goals.data.length) return;
    const list = [...goals.data];
    const [item] = list.splice(index, 1);
    list.splice(target, 0, item);
    goals.setData(list);
    try {
      await apiFetch(`${url}/order`, { method: "PUT", body: { goalIds: list.map((g) => g.id) } });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not re-rank goals");
      await goals.refresh();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Goals</h1>
          <p className="text-sm text-slate-600">
            One priority list across all categories. The manager sets the order and the final status.
          </p>
        </div>
        {!showForm && (
          <Button
            type="button"
            onClick={() => {
              setShowForm(true);
            }}
          >
            <Plus /> New goal
          </Button>
        )}
      </div>

      {showForm && (
        <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
          <h2 className="mb-3 text-lg font-semibold">New SMART goal</h2>
          <GoalForm
            members={members}
            targets={targets}
            submitLabel="Create goal"
            onSubmit={create}
            onCancel={
              goals.data.length > 0
                ? () => {
                    setShowForm(false);
                  }
                : undefined
            }
          />
        </section>
      )}

      <ErrorNote message={error ?? goals.error} />

      {goals.data.length === 0 ? (
        <p className="text-sm text-slate-600">No goals yet.</p>
      ) : (
        <ol className="space-y-2">
          {goals.data.map((goal, index) => (
            <li
              key={goal.id}
              className="flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-white p-3 shadow-xs"
            >
              <span className="w-8 text-center text-lg font-semibold text-slate-400">{index + 1}</span>
              <div className="min-w-48 flex-1">
                <a
                  href={`/p/${projectId}/goals/${goal.id}`}
                  className="font-medium text-slate-900 hover:text-indigo-700"
                >
                  {goal.title}
                </a>
                <p className="text-xs text-slate-500">
                  {CATEGORY_LABELS[goal.category]} · {ownerName(members, goal.owner_member_id)}
                </p>
              </div>
              <ProgressBar
                percent={progressPercent(goal.latest_progress)}
                label={formatProgress(goal.latest_progress)}
              />
              <StatusBadge status={goal.status} />
              <div className="flex gap-1">
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  aria-label={`Move ${goal.title} up`}
                  title={isManager ? "Move up" : MANAGER_ONLY_HINT}
                  disabled={!isManager || index === 0}
                  onClick={() => void move(index, -1)}
                >
                  <ArrowUp />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  aria-label={`Move ${goal.title} down`}
                  title={isManager ? "Move down" : MANAGER_ONLY_HINT}
                  disabled={!isManager || index === goals.data.length - 1}
                  onClick={() => void move(index, 1)}
                >
                  <ArrowDown />
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
