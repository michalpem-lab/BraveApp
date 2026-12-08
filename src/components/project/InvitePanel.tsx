import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorNote, inputClass } from "@/components/project/ui";
import { apiFetch } from "@/lib/client-api";

interface Props {
  projectId: string;
  inviteCode: string;
  isManager: boolean;
  origin: string;
}

export default function InvitePanel({ projectId, inviteCode, isManager, origin }: Props) {
  const [code, setCode] = useState(inviteCode);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const link = `${origin}/join/${code}`;

  async function copy() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
    }, 2000);
  }

  async function rotate() {
    if (!window.confirm("Generate a new link? The current link will stop working for new members.")) return;
    try {
      const result = await apiFetch<{ inviteCode: string }>(`/api/projects/${projectId}/invite`, { method: "POST" });
      setCode(result.inviteCode);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rotate the link");
    }
  }

  return (
    <div className="space-y-2">
      <label htmlFor="invite-link" className="block text-sm font-medium text-slate-700">
        Invite link
      </label>
      <div className="flex gap-2">
        <input
          id="invite-link"
          readOnly
          value={link}
          className={inputClass}
          onFocus={(e) => {
            e.target.select();
          }}
        />
        <Button type="button" variant="outline" onClick={() => void copy()}>
          {copied ? "Copied" : "Copy"}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => void rotate()}
          disabled={!isManager}
          title={isManager ? "Invalidate the current link" : "Only the manager can do this"}
        >
          New link
        </Button>
      </div>
      <p className="text-xs text-slate-500">Anyone with this link can join the project without creating an account.</p>
      <ErrorNote message={error} />
    </div>
  );
}
