import { describe, expect, it } from "vitest";
import { progressUpdateSchema, updateGoalSchema } from "@/lib/schemas";

describe("progressUpdateSchema", () => {
  it("rejects an update without any objective number", () => {
    const result = progressUpdateSchema.safeParse({ note: "going well" });
    expect(result.success).toBe(false);
  });

  it("accepts a measured value without a percent", () => {
    const result = progressUpdateSchema.safeParse({ metricValue: 3, metricTarget: 5, metricUnit: "services" });
    expect(result.success).toBe(true);
  });
});

describe("updateGoalSchema", () => {
  it("does not let clients change status or rank through the edit route", () => {
    const result = updateGoalSchema.safeParse({ title: "Better title", status: "completed", rank: 1 });
    expect(result.success && result.data).toEqual({ title: "Better title" });
  });

  it("rejects an empty patch", () => {
    expect(updateGoalSchema.safeParse({}).success).toBe(false);
  });
});
