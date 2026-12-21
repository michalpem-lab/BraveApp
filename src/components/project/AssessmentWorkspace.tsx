import { useState } from "react";
import { History, Lock, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLiveResource } from "@/components/hooks/useLiveResource";
import AssessmentRadar from "@/components/project/AssessmentRadar";
import { ErrorNote, inputClass, MANAGER_ONLY_HINT } from "@/components/project/ui";
import { ApiError, apiFetch } from "@/lib/client-api";
import { CATEGORIES, CATEGORY_LABELS, LEVELS, type Category } from "@/lib/domain";
import { formatDateTime, memberName } from "@/lib/format";
import { categoryTargets } from "@/lib/targets";
import type { AssessmentEntry, AssessmentState, LevelDefinition, LevelDefinitionVersion, Member } from "@/types";

interface Props {
  projectId: string;
  isManager: boolean;
  members: Member[];
  initialDefinitions: LevelDefinition[];
  initialAssessment: AssessmentState;
}

type DefinitionSaveResult = { kind: "saved" } | { kind: "failed" } | { kind: "conflict"; current: LevelDefinition };

type SaveDefinition = (id: string, body: string, expectedUpdatedAt: string) => Promise<DefinitionSaveResult>;

function isLevelDefinition(value: unknown): value is LevelDefinition {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    "body" in value &&
    typeof value.body === "string" &&
    "updated_at" in value &&
    typeof value.updated_at === "string"
  );
}

type EntryPatch = Partial<{
  currentLevel: number | null;
  currentExplanation: string;
  targetLevel: number | null;
  targetDescription: string;
}>;

export default function AssessmentWorkspace({
  projectId,
  isManager,
  members,
  initialDefinitions,
  initialAssessment,
}: Props) {
  const base = `/api/projects/${projectId}`;
  const definitions = useLiveResource(`${base}/definitions`, initialDefinitions, projectId, ["level_definitions"]);
  const assessment = useLiveResource(`${base}/assessment`, initialAssessment, projectId, [
    "assessments",
    "assessment_entries",
  ]);
  const [error, setError] = useState<string | null>(null);
  const draft = assessment.data.draft;
  const complete = draft?.entries.every((e) => e.current_level !== null && e.target_level !== null) ?? false;

  async function saveDefinition(id: string, body: string, expectedUpdatedAt: string): Promise<DefinitionSaveResult> {
    try {
      const updated = await apiFetch<LevelDefinition>(`${base}/definitions/${id}`, {
        method: "PATCH",
        body: { body, expectedUpdatedAt },
      });
      definitions.setData((prev) => prev.map((d) => (d.id === id ? updated : d)));
      setError(null);
      return { kind: "saved" };
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && isLevelDefinition(err.details)) {
        const current = err.details;
        definitions.setData((prev) => prev.map((d) => (d.id === id ? current : d)));
        setError(null);
        return { kind: "conflict", current };
      }
      setError(err instanceof Error ? err.message : "Could not save the definition");
      return { kind: "failed" };
    }
  }

  async function saveEntry(entryId: string, patch: EntryPatch): Promise<boolean> {
    try {
      const updated = await apiFetch<AssessmentEntry>(`${base}/assessment/entries/${entryId}`, {
        method: "PATCH",
        body: patch,
      });
      assessment.setData((prev) =>
        prev.draft
          ? {
              ...prev,
              draft: { ...prev.draft, entries: prev.draft.entries.map((e) => (e.id === entryId ? updated : e)) },
            }
          : prev,
      );
      setError(null);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the assessment");
      void assessment.refresh();
      return false;
    }
  }

  async function lock() {
    if (!draft) return;
    if (!window.confirm("Lock this assessment? The snapshot becomes read-only and a new draft starts from it.")) return;
    try {
      await apiFetch(`${base}/assessment/lock`, { method: "POST", body: { assessmentId: draft.id } });
      await assessment.refresh();
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not lock the assessment");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Assessment</h1>
          <p className="text-sm text-slate-600">
            Agree on what each level means, then pick where the team is today and where it wants to be by year end.
            Changes appear for everyone within seconds.
          </p>
        </div>
        <Button
          type="button"
          onClick={() => void lock()}
          disabled={!isManager || !complete}
          title={
            !isManager ? MANAGER_ONLY_HINT : complete ? undefined : "Pick current and target levels for every category"
          }
        >
          <Lock /> Lock assessment
        </Button>
      </div>

      <ErrorNote message={error ?? definitions.error ?? assessment.error} />

      {draft && (
        <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs" aria-label="Current vs. target">
          <AssessmentRadar targets={categoryTargets(draft.entries)} className="mx-auto max-w-md" />
        </section>
      )}

      {assessment.data.locked.length > 0 && (
        <section className="rounded-lg border border-slate-200 bg-white p-4 text-sm">
          <h2 className="font-medium">Locked snapshots</h2>
          <ul className="mt-2 space-y-1">
            {assessment.data.locked.map((a) => (
              <li key={a.id}>
                <a className="text-brand-700 hover:underline" href={`/p/${projectId}/report?assessment=${a.id}`}>
                  Locked {a.locked_at ? formatDateTime(a.locked_at) : ""}
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {CATEGORIES.map((category) => (
        <CategoryCard
          key={category}
          category={category}
          projectId={projectId}
          members={members}
          definitions={definitions.data.filter((d) => d.category === category)}
          entry={draft?.entries.find((e) => e.category === category) ?? null}
          onSaveDefinition={saveDefinition}
          onSaveEntry={saveEntry}
        />
      ))}
    </div>
  );
}

interface CategoryCardProps {
  category: Category;
  projectId: string;
  members: Member[];
  definitions: LevelDefinition[];
  entry: AssessmentEntry | null;
  onSaveDefinition: SaveDefinition;
  onSaveEntry: (entryId: string, patch: EntryPatch) => Promise<boolean>;
}

function CategoryCard({
  category,
  projectId,
  members,
  definitions,
  entry,
  onSaveDefinition,
  onSaveEntry,
}: CategoryCardProps) {
  const label = CATEGORY_LABELS[category];
  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-xs" aria-labelledby={`cat-${category}`}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <h2 id={`cat-${category}`} className="text-lg font-semibold">
          {label}
        </h2>
        <p className="text-sm text-slate-600">
          Current <strong>{entry?.current_level ?? "–"}</strong> → Target <strong>{entry?.target_level ?? "–"}</strong>
        </p>
      </header>

      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs text-slate-500 uppercase">
          <tr>
            <th className="w-12 px-4 py-2">Level</th>
            <th className="px-4 py-2">What it means for us</th>
            <th className="w-20 px-2 py-2 text-center">Current</th>
            <th className="w-20 px-2 py-2 text-center">Target</th>
          </tr>
        </thead>
        <tbody>
          {LEVELS.map((level) => {
            const definition = definitions.find((d) => d.level === level);
            return (
              <tr key={level} className="border-t border-slate-100 align-top">
                <td className="px-4 py-3 font-semibold">{level}</td>
                <td className="px-4 py-3">
                  {definition && (
                    <DefinitionCell
                      definition={definition}
                      projectId={projectId}
                      members={members}
                      onSave={onSaveDefinition}
                    />
                  )}
                </td>
                {(["current", "target"] as const).map((kind) => {
                  const selected = kind === "current" ? entry?.current_level : entry?.target_level;
                  return (
                    <td key={kind} className="px-2 py-3 text-center">
                      <input
                        type="radio"
                        name={`${category}-${kind}`}
                        aria-label={`${label} ${kind} level ${String(level)}`}
                        className="accent-brand-600 size-4"
                        checked={selected === level}
                        disabled={!entry}
                        onChange={() => {
                          if (entry) {
                            void onSaveEntry(
                              entry.id,
                              kind === "current" ? { currentLevel: level } : { targetLevel: level },
                            );
                          }
                        }}
                      />
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>

      {entry && (
        <div className="grid gap-4 border-t border-slate-200 p-4 md:grid-cols-2">
          <AutoSaveTextarea
            id={`${category}-current-explanation`}
            label="Why we are at this level today"
            value={entry.current_explanation}
            placeholder="We have documented process but inconsistent enforcement"
            onSave={(v) => onSaveEntry(entry.id, { currentExplanation: v })}
          />
          <AutoSaveTextarea
            id={`${category}-target-description`}
            label="What the target level looks like for us"
            value={entry.target_description}
            placeholder="Documented process, consistent enforcement, automated checks"
            onSave={(v) => onSaveEntry(entry.id, { targetDescription: v })}
          />
        </div>
      )}
    </section>
  );
}

function DefinitionCell({
  definition,
  projectId,
  members,
  onSave,
}: {
  definition: LevelDefinition;
  projectId: string;
  members: Member[];
  onSave: SaveDefinition;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(definition.body);
  // The version the text is based on; captured when editing starts because live updates replace `definition`.
  const [baseUpdatedAt, setBaseUpdatedAt] = useState(definition.updated_at);
  const [conflict, setConflict] = useState<LevelDefinition | null>(null);
  const [history, setHistory] = useState<LevelDefinitionVersion[] | null>(null);

  async function toggleHistory() {
    if (history) {
      setHistory(null);
      return;
    }
    setHistory(
      await apiFetch<LevelDefinitionVersion[]>(`/api/projects/${projectId}/definitions/${definition.id}/versions`),
    );
  }

  if (editing && conflict) {
    return (
      <div role="alert" className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3">
        <p className="text-sm font-medium text-amber-900">
          Changed by {conflict.updated_by ? memberName(members, conflict.updated_by) : "someone"} at{" "}
          {formatDateTime(conflict.updated_at)}
        </p>
        <div>
          <p className="text-xs font-medium text-slate-500 uppercase">Their wording</p>
          <p className="whitespace-pre-line">{conflict.body}</p>
        </div>
        <div>
          <p className="text-xs font-medium text-slate-500 uppercase">Your text</p>
          <p className="whitespace-pre-line">{text}</p>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            type="button"
            onClick={() => {
              setBaseUpdatedAt(conflict.updated_at);
              setConflict(null);
            }}
          >
            Keep editing mine
          </Button>
          <Button
            size="sm"
            type="button"
            variant="outline"
            onClick={() => {
              setConflict(null);
              setEditing(false);
            }}
          >
            Use theirs
          </Button>
        </div>
      </div>
    );
  }

  if (editing) {
    return (
      <div className="space-y-2">
        <textarea
          aria-label={`Definition for level ${String(definition.level)}`}
          className={inputClass}
          rows={3}
          value={text}
          maxLength={2000}
          onChange={(e) => {
            setText(e.target.value);
          }}
        />
        <div className="flex gap-2">
          <Button
            size="sm"
            type="button"
            disabled={!text.trim()}
            onClick={() =>
              void onSave(definition.id, text, baseUpdatedAt).then((result) => {
                if (result.kind === "saved") setEditing(false);
                else if (result.kind === "conflict") setConflict(result.current);
              })
            }
          >
            Save
          </Button>
          <Button
            size="sm"
            type="button"
            variant="outline"
            onClick={() => {
              setEditing(false);
            }}
          >
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <p className="whitespace-pre-line">{definition.body}</p>
      <div className="mt-1 flex items-center gap-3 text-xs text-slate-500">
        <button
          type="button"
          className="hover:text-brand-700 inline-flex items-center gap-1"
          onClick={() => {
            setText(definition.body);
            setBaseUpdatedAt(definition.updated_at);
            setConflict(null);
            setEditing(true);
          }}
        >
          <Pencil className="size-3" /> Edit
        </button>
        <button
          type="button"
          className="hover:text-brand-700 inline-flex items-center gap-1"
          onClick={() => void toggleHistory()}
        >
          <History className="size-3" /> {history ? "Hide history" : "History"}
        </button>
        {definition.updated_by && (
          <span>
            edited by {memberName(members, definition.updated_by)} · {formatDateTime(definition.updated_at)}
          </span>
        )}
      </div>
      {history && (
        <ol className="mt-2 space-y-1 border-l-2 border-slate-200 pl-3 text-xs text-slate-600">
          {history.map((v) => (
            <li key={v.id}>
              <span className="text-slate-400">
                {formatDateTime(v.changed_at)} · {v.changed_by ? memberName(members, v.changed_by) : "default"}
              </span>
              <p className="whitespace-pre-line">{v.body}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// Holds a local draft while the user edits (so remote updates don't clobber typing); shows the live value otherwise.
function AutoSaveTextarea({
  id,
  label,
  value,
  placeholder,
  onSave,
}: {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  onSave: (value: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label} {saving && <span className="text-xs font-normal text-slate-400">saving…</span>}
      </label>
      <textarea
        id={id}
        rows={3}
        maxLength={2000}
        className={inputClass}
        placeholder={placeholder}
        value={draft ?? value}
        onFocus={() => {
          setDraft(value);
        }}
        onChange={(e) => {
          setDraft(e.target.value);
        }}
        onBlur={() => {
          const next = (draft ?? value).trim();
          if (next === value) {
            setDraft(null);
            return;
          }
          setSaving(true);
          void onSave(next).then((ok) => {
            setSaving(false);
            // Keep the unsaved text on failure so the user can retry or copy it.
            if (ok) setDraft(null);
          });
        }}
      />
    </div>
  );
}
