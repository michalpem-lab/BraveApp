import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorNote } from "@/components/project/ui";
import { apiFetch } from "@/lib/client-api";
import { joinProjectSchema } from "@/lib/schemas";

export default function JoinForm({ code }: { code: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function join() {
    const parsed = joinProjectSchema.safeParse({ code });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid personal link");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const { projectId } = await apiFetch<{ projectId: string }>("/api/join", { method: "POST", body: parsed.data });
      window.location.assign(`/p/${projectId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join the project");
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <ErrorNote message={error} />
      <Button type="button" disabled={pending} className="w-full" onClick={() => void join()}>
        {pending ? "Joining…" : "Join the team"}
      </Button>
    </div>
  );
}
