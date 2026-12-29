import { describe, expect, it } from "vitest";
import {
  addMembersSchema,
  clientErrorSchema,
  createProjectSchema,
  joinProjectSchema,
  progressUpdateSchema,
  updateDefinitionSchema,
  updateGoalSchema,
} from "@/lib/schemas";

describe("updateDefinitionSchema", () => {
  it("accepts the body with a microsecond updated_at token and keeps it untouched", () => {
    const expectedUpdatedAt = "2026-12-21T10:00:00.123456+00:00";
    const result = updateDefinitionSchema.safeParse({ body: "Light process", expectedUpdatedAt });
    expect(result.success && result.data).toEqual({ body: "Light process", expectedUpdatedAt });
  });

  it("rejects a missing or malformed base version", () => {
    expect(updateDefinitionSchema.safeParse({ body: "Light process" }).success).toBe(false);
    expect(updateDefinitionSchema.safeParse({ body: "Light process", expectedUpdatedAt: "yesterday" }).success).toBe(
      false,
    );
  });
});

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

describe("clientErrorSchema", () => {
  const valid = { source: "error", message: "  boom ", path: "/p/x" };

  it("trims text and treats stack and projectId as optional", () => {
    const result = clientErrorSchema.safeParse(valid);
    expect(result.success && result.data).toEqual({ source: "error", message: "boom", path: "/p/x" });
  });

  it("rejects an unknown source, an empty message and a malformed project id", () => {
    expect(clientErrorSchema.safeParse({ ...valid, source: "console" }).success).toBe(false);
    expect(clientErrorSchema.safeParse({ ...valid, message: "   " }).success).toBe(false);
    expect(clientErrorSchema.safeParse({ ...valid, projectId: "not-a-uuid" }).success).toBe(false);
  });

  it("enforces the length limits", () => {
    expect(clientErrorSchema.safeParse({ ...valid, message: "m".repeat(501) }).success).toBe(false);
    expect(clientErrorSchema.safeParse({ ...valid, stack: "s".repeat(4001) }).success).toBe(false);
    expect(clientErrorSchema.safeParse({ ...valid, path: "/".repeat(301) }).success).toBe(false);
    const atLimit = { ...valid, message: "m".repeat(500), stack: "s".repeat(4000), path: "/".repeat(300) };
    expect(clientErrorSchema.safeParse(atLimit).success).toBe(true);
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
