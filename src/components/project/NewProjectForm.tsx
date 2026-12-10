import { useState, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { ErrorNote, Field, inputClass } from "@/components/project/ui";
import { apiFetch } from "@/lib/client-api";
import { createProjectSchema } from "@/lib/schemas";

export default function NewProjectForm({ defaultYear }: { defaultYear: number }) {
  const [name, setName] = useState("");
  const [year, setYear] = useState(String(defaultYear));
  const [managerName, setManagerName] = useState("");
  const [team, setTeam] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const members = team.split("\n").filter((line) => line.trim() !== "");
    const parsed = createProjectSchema.safeParse({ name, year, managerName, members });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid input");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const { id } = await apiFetch<{ id: string }>("/api/projects", { method: "POST", body: parsed.data });
      window.location.assign(`/p/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the project");
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Project name" htmlFor="name">
        <input
          id="name"
          className={inputClass}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
          }}
          placeholder="Platform team planning"
          maxLength={120}
          required
        />
      </Field>
      <Field label="Year" htmlFor="year">
        <input
          id="year"
          type="number"
          className={inputClass}
          value={year}
          onChange={(e) => {
            setYear(e.target.value);
          }}
          min={2000}
          max={2100}
          required
        />
      </Field>
      <Field label="Your name (shown to the team)" htmlFor="managerName">
        <input
          id="managerName"
          className={inputClass}
          value={managerName}
          onChange={(e) => {
            setManagerName(e.target.value);
          }}
          maxLength={60}
          required
        />
      </Field>
      <Field label="Team members (one name per line, optional)" htmlFor="team">
        <textarea
          id="team"
          className={inputClass}
          rows={5}
          value={team}
          onChange={(e) => {
            setTeam(e.target.value);
          }}
          placeholder={"Ana Kowalska\nBen Nowak"}
        />
      </Field>
      <p className="text-xs text-slate-500">
        Each person gets a personal link to join. You can add or change people later on the project page.
      </p>
      <ErrorNote message={error} />
      <Button type="submit" disabled={pending}>
        {pending ? "Creating…" : "Create project"}
      </Button>
    </form>
  );
}
