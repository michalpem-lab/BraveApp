import { describe, expect, it } from "vitest";
import {
  addMembersSchema,
  createProjectSchema,
  joinProjectSchema,
  progressUpdateSchema,
  updateGoalSchema,
} from "@/lib/schemas";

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

describe("team roster schemas", () => {
  it("trims member names and defaults to an empty team", () => {
    const withTeam = createProjectSchema.parse({ name: "P", year: 2027, managerName: "Mia", members: ["  Ana "] });
    const withoutTeam = createProjectSchema.parse({ name: "P", year: 2027, managerName: "Mia" });
    expect(withTeam.members).toEqual(["Ana"]);
    expect(withoutTeam.members).toEqual([]);
  });

  it("rejects blank names and more than 50 people", () => {
    expect(addMembersSchema.safeParse({ names: ["  "] }).success).toBe(false);
    expect(addMembersSchema.safeParse({ names: Array.from({ length: 51 }, (_, i) => `P${i}`) }).success).toBe(false);
    expect(addMembersSchema.safeParse({ names: [] }).success).toBe(false);
  });

  it("accepts only a personal link code", () => {
    expect(joinProjectSchema.safeParse({ code: "a".repeat(32) }).success).toBe(true);
    expect(joinProjectSchema.safeParse({ code: "Smoke Test Project" }).success).toBe(false);
  });
});
