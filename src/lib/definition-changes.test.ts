import { describe, expect, it } from "vitest";
import { diffDefinitions, latestLocked, parseSnapshot } from "@/lib/definition-changes";
import type { Assessment, SnapshotDefinition } from "@/types";

const snapshot: SnapshotDefinition[] = [
  { category: "quality", level: 1, body: "No process" },
  { category: "quality", level: 2, body: "Informal process" },
  { category: "people", level: 1, body: "No onboarding" },
];

function assessment(id: string, overrides: Partial<Assessment> = {}): Assessment {
  return {
    id,
    project_id: "p1",
    status: "locked",
    definitions_snapshot: null,
    created_at: "2027-01-01T00:00:00Z",
    locked_at: null,
    locked_by: null,
    ...overrides,
  };
}

describe("diffDefinitions", () => {
  it("returns nothing when no definition changed", () => {
    expect(diffDefinitions(snapshot, snapshot)).toEqual([]);
  });

  it("reports a changed body with both texts", () => {
    const current = [{ category: "quality" as const, level: 1, body: "Light, not written process" }];
    expect(diffDefinitions(snapshot, current)).toEqual([
      { category: "quality", level: 1, agreed: "No process", current: "Light, not written process" },
    ]);
  });

  it("orders changes by category, then level", () => {
    const current = [
      { category: "people" as const, level: 1, body: "Buddy system" },
      { category: "quality" as const, level: 2, body: "Written process" },
      { category: "quality" as const, level: 1, body: "Light process" },
    ];
    expect(diffDefinitions(snapshot, current).map((c) => [c.category, c.level])).toEqual([
      ["quality", 1],
      ["quality", 2],
      ["people", 1],
    ]);
  });

  it("ignores levels missing from the snapshot", () => {
    const current = [{ category: "technology" as const, level: 3, body: "Added later" }];
    expect(diffDefinitions(snapshot, current)).toEqual([]);
  });
});

describe("parseSnapshot", () => {
  it("returns null for missing or malformed JSON", () => {
    expect(parseSnapshot(null)).toBeNull();
    expect(parseSnapshot({ category: "quality", level: 1, body: "x" })).toBeNull();
    expect(parseSnapshot([...snapshot, { category: "unknown", level: 1, body: "x" }])).toBeNull();
  });

  it("returns the parsed definitions for a valid snapshot", () => {
    expect(parseSnapshot(snapshot)).toEqual(snapshot);
  });
});

describe("latestLocked", () => {
  const first = assessment("L1", { locked_at: "2027-02-01T10:00:00Z" });
  const second = assessment("L2", { locked_at: "2027-03-01T10:00:00Z" });

  it("picks the assessment locked last, whatever the input order", () => {
    expect(latestLocked([first, second])?.id).toBe("L2");
    expect(latestLocked([second, first])?.id).toBe("L2");
  });

  it("ignores drafts", () => {
    const draft = assessment("D", { status: "draft", created_at: "2027-04-01T00:00:00Z" });
    expect(latestLocked([draft, first])?.id).toBe("L1");
  });

  it("returns null when nothing is locked", () => {
    expect(latestLocked([])).toBeNull();
    expect(latestLocked([assessment("D", { status: "draft" })])).toBeNull();
  });
});
