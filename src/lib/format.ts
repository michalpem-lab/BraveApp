import type { Member, ProgressUpdate } from "@/types";

export function memberName(members: readonly Member[], userId: string | null): string {
  if (!userId) return "Unassigned";
  return members.find((m) => m.user_id === userId)?.display_name ?? "Former member";
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, "");
}

// Human-readable objective metric, e.g. "60%" or "3 / 5 services (60%)".
export function formatProgress(update: ProgressUpdate | null): string {
  if (!update) return "No progress yet";
  const parts: string[] = [];
  if (update.metric_value !== null) {
    const unit = update.metric_unit ? ` ${update.metric_unit}` : "";
    const target = update.metric_target !== null ? ` / ${formatNumber(update.metric_target)}` : "";
    parts.push(`${formatNumber(update.metric_value)}${target}${unit}`);
  }
  if (update.percent_complete !== null) {
    const pct = `${formatNumber(update.percent_complete)}%`;
    parts.push(parts.length > 0 ? `(${pct})` : pct);
  }
  return parts.join(" ");
}

// Percent for a progress bar: explicit percent wins, otherwise value/target when both are known.
export function progressPercent(update: ProgressUpdate | null): number | null {
  if (!update) return null;
  if (update.percent_complete !== null) return clamp(update.percent_complete);
  if (update.metric_value !== null && update.metric_target !== null && update.metric_target !== 0) {
    return clamp((update.metric_value / update.metric_target) * 100);
  }
  return null;
}

function clamp(value: number): number {
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { dateStyle: "medium" });
}
