import { useState, type SubmitEvent } from "react";
import { Pencil, Reply, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLiveResource } from "@/components/hooks/useLiveResource";
import { GoalForm, type CategoryTarget, type GoalFormValues } from "@/components/project/GoalForm";
import { ErrorNote, Field, inputClass, MANAGER_ONLY_HINT, ProgressBar, StatusBadge } from "@/components/project/ui";
import { apiFetch } from "@/lib/client-api";
import { CATEGORY_LABELS, GOAL_STATUSES, GOAL_STATUS_LABELS, type Category, type GoalStatus } from "@/lib/domain";
import { formatDate, formatDateTime, formatProgress, memberName, ownerName, progressPercent } from "@/lib/format";
import { progressUpdateSchema } from "@/lib/schemas";
import type { GoalComment, GoalDetail, Member } from "@/types";

interface Props {
  projectId: string;
  isManager: boolean;
  currentUserId: string;
  members: Member[];
  targets: Record<Category, CategoryTarget>;
  initial: GoalDetail;
}

export default function GoalDetailView({ projectId, isManager, currentUserId, members, targets, initial }: Props) {
  const url = `/api/projects/${projectId}/goals/${initial.goal.id}`;
  const detail = useLiveResource(url, initial, projectId, ["goals", "goal_progress_updates", "goal_comments"]);
  const { goal, progress, comments } = detail.data;
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = progress[0] ?? null;

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    try {
      await action();
      await detail.refresh();
      setError(null);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      return false;
    }
  }

  async function saveEdit(values: GoalFormValues) {
    await apiFetch(url, { method: "PATCH", body: values });
    await detail.refresh();
    setEditing(false);
  }

  async function remove() {
    if (!window.confirm("Delete this goal with its progress and comments?")) return;
    try {
      await apiFetch(url, { method: "DELETE" });
      window.location.assign(`/p/${projectId}/goals`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete the goal");
    }
  }

  return (
    <div className="space-y-6">
      <a href={`/p/${projectId}/goals`} className="text-sm text-indigo-700 hover:underline">
        ← All goals
      </a>
      <ErrorNote message={error ?? detail.error} />

      <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
        {editing ? (
          <GoalForm
            members={members}
            targets={targets}
            initial={{
              category: goal.category,
              title: goal.title,
              description: goal.description,
              successMetric: goal.success_metric,
              targetDate: goal.target_date,
              ownerId: goal.owner_member_id,
            }}
            submitLabel="Save changes"
            onSubmit={saveEdit}
            onCancel={() => {
              setEditing(false);
            }}
          />
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-semibold">{goal.title}</h1>
                <p className="text-sm text-slate-600">
                  {CATEGORY_LABELS[goal.category]} · Owner: {ownerName(members, goal.owner_member_id)}
                  {goal.target_date && <> · Due {formatDate(goal.target_date)}</>}
                </p>
              </div>
              <StatusBadge status={goal.status} />
            </div>
            <p className="text-sm">
              <span className="font-medium">Success metric:</span> {goal.success_metric}
            </p>
            {goal.description && <p className="text-sm whitespace-pre-line text-slate-700">{goal.description}</p>}
            <ProgressBar percent={progressPercent(latest)} label={formatProgress(latest)} />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setEditing(true);
                }}
              >
                <Pencil /> Edit
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!isManager}
                title={isManager ? undefined : MANAGER_ONLY_HINT}
                onClick={() => void remove()}
              >
                <Trash2 /> Delete
              </Button>
            </div>
          </div>
        )}
      </section>

      <StatusSection
        key={goal.status}
        status={goal.status}
        isManager={isManager}
        changedAt={goal.status_changed_at}
        changedBy={memberName(members, goal.status_changed_by)}
        onChange={(status) => run(() => apiFetch(`${url}/status`, { method: "PUT", body: { status } }))}
      />

      <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
        <h2 className="mb-3 text-lg font-semibold">Progress</h2>
        <ProgressForm onSubmit={(values) => run(() => apiFetch(`${url}/progress`, { method: "POST", body: values }))} />
        <ol className="mt-4 space-y-3">
          {progress.map((p) => (
            <li key={p.id} className="border-l-2 border-indigo-200 pl-3 text-sm">
              <p className="font-medium">{formatProgress(p)}</p>
              {p.note && <p className="whitespace-pre-line text-slate-700">{p.note}</p>}
              <p className="text-xs text-slate-500">
                {memberName(members, p.author_id)} · {formatDateTime(p.created_at)}
              </p>
            </li>
          ))}
          {progress.length === 0 && <li className="text-sm text-slate-500">No updates yet.</li>}
        </ol>
      </section>

      <CommentsSection
        comments={comments}
        members={members}
        currentUserId={currentUserId}
        isManager={isManager}
        onAdd={(body, parentId) => run(() => apiFetch(`${url}/comments`, { method: "POST", body: { body, parentId } }))}
        onDelete={(id) => run(() => apiFetch(`${url}/comments/${id}`, { method: "DELETE" }))}
      />
    </div>
  );
}

function StatusSection({
  status,
  isManager,
  changedAt,
  changedBy,
  onChange,
}: {
  status: GoalStatus;
  isManager: boolean;
  changedAt: string | null;
  changedBy: string;
  onChange: (status: GoalStatus) => Promise<boolean>;
}) {
  const [selected, setSelected] = useState<GoalStatus>(status);
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
      <h2 className="mb-3 text-lg font-semibold">Status</h2>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Goal status" htmlFor="goal-status">
          <select
            id="goal-status"
            className={inputClass}
            value={selected}
            disabled={!isManager}
            onChange={(e) => {
              setSelected(e.target.value as GoalStatus);
            }}
          >
            {GOAL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {GOAL_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </Field>
        <Button type="button" disabled={!isManager || selected === status} onClick={() => void onChange(selected)}>
          Update status
        </Button>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {isManager ? "Only you, as manager, can change the status." : MANAGER_ONLY_HINT + "."}
        {changedAt && ` Last changed by ${changedBy} on ${formatDateTime(changedAt)}.`}
      </p>
    </section>
  );
}

function toNumber(value: string): number | null {
  if (value.trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function ProgressForm({ onSubmit }: { onSubmit: (values: unknown) => Promise<boolean> }) {
  const [percent, setPercent] = useState("");
  const [value, setValue] = useState("");
  const [target, setTarget] = useState("");
  const [unit, setUnit] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = progressUpdateSchema.safeParse({
      percentComplete: toNumber(percent),
      metricValue: toNumber(value),
      metricTarget: toNumber(target),
      metricUnit: unit.trim() || null,
      note,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid input");
      return;
    }
    setError(null);
    if (!(await onSubmit(parsed.data))) return;
    setPercent("");
    setValue("");
    setNote("");
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="% complete" htmlFor="p-percent">
          <input
            id="p-percent"
            type="number"
            min={0}
            max={100}
            className={inputClass}
            value={percent}
            onChange={(e) => {
              setPercent(e.target.value);
            }}
          />
        </Field>
        <Field label="Measured value" htmlFor="p-value">
          <input
            id="p-value"
            type="number"
            step="any"
            className={inputClass}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
            }}
          />
        </Field>
        <Field label="Target value" htmlFor="p-target">
          <input
            id="p-target"
            type="number"
            step="any"
            className={inputClass}
            value={target}
            onChange={(e) => {
              setTarget(e.target.value);
            }}
          />
        </Field>
        <Field label="Unit" htmlFor="p-unit">
          <input
            id="p-unit"
            className={inputClass}
            maxLength={40}
            placeholder="services"
            value={unit}
            onChange={(e) => {
              setUnit(e.target.value);
            }}
          />
        </Field>
      </div>
      <Field label="What changed" htmlFor="p-note">
        <textarea
          id="p-note"
          rows={2}
          className={inputClass}
          maxLength={2000}
          placeholder="3 of 5 services now have CI linting checks"
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
          }}
        />
      </Field>
      <ErrorNote message={error} />
      <Button type="submit">Add update</Button>
    </form>
  );
}

function CommentsSection({
  comments,
  members,
  currentUserId,
  isManager,
  onAdd,
  onDelete,
}: {
  comments: GoalComment[];
  members: Member[];
  currentUserId: string;
  isManager: boolean;
  onAdd: (body: string, parentId: string | null) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
}) {
  const roots = comments.filter((c) => c.parent_id === null);
  const replies = (id: string) => comments.filter((c) => c.parent_id === id);
  const [replyTo, setReplyTo] = useState<string | null>(null);

  function renderComment(comment: GoalComment, canReply: boolean) {
    const canDelete = isManager || comment.author_id === currentUserId;
    return (
      <div className="text-sm">
        <p className="text-xs text-slate-500">
          <span className="font-medium text-slate-700">{memberName(members, comment.author_id)}</span> ·{" "}
          {formatDateTime(comment.created_at)}
        </p>
        <p className="whitespace-pre-line">{comment.body}</p>
        <div className="mt-1 flex gap-3 text-xs text-slate-500">
          {canReply && (
            <button
              type="button"
              className="inline-flex items-center gap-1 hover:text-indigo-700"
              onClick={() => {
                setReplyTo(replyTo === comment.id ? null : comment.id);
              }}
            >
              <Reply className="size-3" /> Reply
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              className="inline-flex items-center gap-1 hover:text-red-700"
              onClick={() => void onDelete(comment.id)}
            >
              <Trash2 className="size-3" /> Delete
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs">
      <h2 className="mb-3 text-lg font-semibold">Discussion</h2>
      <ul className="space-y-4">
        {roots.map((root) => (
          <li key={root.id} className="space-y-2">
            {renderComment(root, true)}
            <ul className="ml-6 space-y-2 border-l border-slate-200 pl-3">
              {replies(root.id).map((reply) => (
                <li key={reply.id}>{renderComment(reply, false)}</li>
              ))}
              {replyTo === root.id && (
                <li>
                  <CommentForm
                    label="Reply"
                    onSubmit={async (body) => {
                      const ok = await onAdd(body, root.id);
                      if (ok) setReplyTo(null);
                      return ok;
                    }}
                  />
                </li>
              )}
            </ul>
          </li>
        ))}
        {roots.length === 0 && <li className="text-sm text-slate-500">No comments yet.</li>}
      </ul>
      <div className="mt-4">
        <CommentForm label="Add a comment" onSubmit={(body) => onAdd(body, null)} />
      </div>
    </section>
  );
}

function CommentForm({ label, onSubmit }: { label: string; onSubmit: (body: string) => Promise<boolean> }) {
  const [body, setBody] = useState("");
  const id = `comment-${label.replace(/\s+/g, "-").toLowerCase()}`;
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!body.trim()) return;
        void onSubmit(body.trim()).then((ok) => {
          if (ok) setBody("");
        });
      }}
    >
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <textarea
        id={id}
        rows={2}
        maxLength={4000}
        className={inputClass}
        placeholder={label}
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
        }}
      />
      <Button type="submit" size="sm" disabled={!body.trim()}>
        {label === "Reply" ? "Reply" : "Comment"}
      </Button>
    </form>
  );
}
