import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { GOAL_STATUS_LABELS, GOAL_STATUS_STYLES, type GoalStatus } from "@/lib/domain";

export const inputClass =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200 disabled:bg-slate-100";

export function StatusBadge({ status }: { status: GoalStatus }) {
  return (
    <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", GOAL_STATUS_STYLES[status])}>
      {GOAL_STATUS_LABELS[status]}
    </span>
  );
}

export function ProgressBar({ percent, label }: { percent: number | null; label: string }) {
  return (
    <div className="min-w-32">
      <div
        className="h-2 overflow-hidden rounded-full bg-slate-200"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent ?? undefined}
      >
        <div className="h-full bg-indigo-500" style={{ width: `${String(percent ?? 0)}%` }} />
      </div>
      <p className="mt-1 text-xs text-slate-600">{label}</p>
    </div>
  );
}

export function ErrorNote({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
      {message}
    </p>
  );
}

export function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      {children}
    </div>
  );
}

export const MANAGER_ONLY_HINT = "Only the manager can do this";
