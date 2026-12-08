import { describe, expect, it } from "vitest";
import { formatProgress, progressPercent } from "@/lib/format";
import type { ProgressUpdate } from "@/types";

function update(fields: Partial<ProgressUpdate>): ProgressUpdate {
  return {
    id: "u",
    goal_id: "g",
    project_id: "p",
    percent_complete: null,
    metric_value: null,
    metric_target: null,
    metric_unit: null,
    note: "",
    author_id: null,
    created_at: "2027-03-01T10:00:00Z",
    ...fields,
  };
}

describe("formatProgress", () => {
  it("combines measured value, target, unit and percent", () => {
    expect(
      formatProgress(update({ metric_value: 3, metric_target: 5, metric_unit: "services", percent_complete: 60 })),
    ).toBe("3 / 5 services (60%)");
  });

  it("handles missing progress", () => {
    expect(formatProgress(null)).toBe("No progress yet");
  });
});

describe("progressPercent", () => {
  it("prefers the explicit percent", () => {
    expect(progressPercent(update({ percent_complete: 40, metric_value: 1, metric_target: 2 }))).toBe(40);
  });

  it("derives and clamps percent from value and target", () => {
    expect(progressPercent(update({ metric_value: 3, metric_target: 5 }))).toBe(60);
    expect(progressPercent(update({ metric_value: 12, metric_target: 10 }))).toBe(100);
    expect(progressPercent(update({ metric_value: 5, metric_target: 0 }))).toBeNull();
  });
});
