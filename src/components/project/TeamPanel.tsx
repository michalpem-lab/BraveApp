import { useState, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { useLiveResource } from "@/components/hooks/useLiveResource";
import { ErrorNote, inputClass } from "@/components/project/ui";
import { apiFetch } from "@/lib/client-api";
import { addMembersSchema } from "@/lib/schemas";
import type { RosterEntry } from "@/lib/services/members";

interface Props {
  projectId: string;
  origin: string;
  initialRoster: RosterEntry[];
}

// Manager's view of the team: personal links plus add, rename, remove and reset.
export default function TeamPanel({ projectId, origin, initialRoster }: Props) {
  const url = `/api/projects/${projectId}/members`;
  const roster = useLiveResource(url, initialRoster, projectId, ["project_members"]);
  const [names, setNames] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      setError(null);
      await roster.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    }
  }

  async function add(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = addMembersSchema.safeParse({ names: names.split("\n").filter((n) => n.trim() !== "") });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid names");
      return;
    }
    await run(async () => {
      await apiFetch(url, { method: "POST", body: parsed.data });
      setNames("");
    });
  }

  async function copy(entry: RosterEntry) {
    if (!entry.code) return;
    await navigator.clipboard.writeText(`${origin}/join/${entry.code}`);
    setCopied(entry.id);
    setTimeout(() => {
      setCopied(null);
    }, 2000);
  }

  function rename(entry: RosterEntry) {
    const displayName = window.prompt("New name", entry.displayName)?.trim();
    if (!displayName || displayName === entry.displayName) return;
    void run(() => apiFetch(`${url}/${entry.id}`, { method: "PATCH", body: { displayName } }));
  }

  function remove(entry: RosterEntry) {
    if (
      !window.confirm(
        `Remove ${entry.displayName}? Their goals become unassigned; their past contributions keep their name.`,
      )
    )
      return;
    void run(() => apiFetch(`${url}/${entry.id}`, { method: "DELETE" }));
  }

  function reset(entry: RosterEntry) {
    if (
      !window.confirm(`Reset ${entry.displayName}'s link? Their device is signed out and the old link stops working.`)
    )
      return;
    void run(() => apiFetch(`${url}/${entry.id}/link`, { method: "POST" }));
  }

  return (
    <div className="space-y-3">
      <h2 className="font-semibold">Team ({roster.data.length})</h2>
      <p className="text-xs text-slate-500">
        Send each person their own link. Opening it on a new device signs out the previous one.
      </p>
      <ul className="space-y-2 text-sm">
        {roster.data.map((entry) => (
          <li key={entry.id} className="border-t border-slate-100 pt-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">{entry.displayName}</span>
              <span className="text-xs text-slate-500">
                {entry.role === "manager" ? "manager" : entry.joined ? "Joined" : "Not joined yet"}
              </span>
            </div>
            {entry.role === "member" && (
              <div className="mt-1 flex flex-wrap gap-1">
                <Button type="button" size="sm" variant="outline" onClick={() => void copy(entry)}>
                  {copied === entry.id ? "Copied" : "Copy link"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    rename(entry);
                  }}
                >
                  Rename
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    reset(entry);
                  }}
                >
                  Reset link
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    remove(entry);
                  }}
                >
                  Remove
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="space-y-2" noValidate>
        <label htmlFor="add-members" className="block text-sm font-medium text-slate-700">
          Add people (one name per line)
        </label>
        <textarea
          id="add-members"
          className={inputClass}
          rows={2}
          value={names}
          onChange={(e) => {
            setNames(e.target.value);
          }}
        />
        <Button type="submit" size="sm" disabled={names.trim() === ""}>
          Add
        </Button>
      </form>
      <ErrorNote message={error ?? roster.error} />
    </div>
  );
}
