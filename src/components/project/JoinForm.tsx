import { useState, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { ErrorNote, Field, inputClass } from "@/components/project/ui";
import { apiFetch } from "@/lib/client-api";
import { joinProjectSchema } from "@/lib/schemas";

export default function JoinForm({ code }: { code: string }) {
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const parsed = joinProjectSchema.safeParse({ code, displayName });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid input");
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
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Your name" htmlFor="displayName">
        <input
          id="displayName"
          className={inputClass}
          value={displayName}
          onChange={(e) => {
            setDisplayName(e.target.value);
          }}
          placeholder="How the team will see you"
          maxLength={60}
          required
        />
      </Field>
      <ErrorNote message={error} />
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Joining…" : "Join the team"}
      </Button>
    </form>
  );
}
