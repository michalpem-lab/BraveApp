import { z } from "astro/zod";
import { CATEGORIES, type Category } from "@/lib/domain";
import type { Assessment, LevelDefinition, SnapshotDefinition } from "@/types";

export interface DefinitionChange {
  category: Category;
  level: number;
  agreed: string;
  current: string;
}

const snapshotSchema = z.array(
  z.object({ category: z.enum(CATEGORIES), level: z.number(), body: z.string() }),
) satisfies z.ZodType<SnapshotDefinition[]>;

export function parseSnapshot(value: unknown): SnapshotDefinition[] | null {
  const result = snapshotSchema.safeParse(value);
  return result.success ? result.data : null;
}

export function latestLocked(assessments: readonly Assessment[]): Assessment | null {
  let latest: Assessment | null = null;
  for (const assessment of assessments) {
    if (assessment.status !== "locked" || assessment.locked_at === null) continue;
    if (latest?.locked_at == null || Date.parse(assessment.locked_at) > Date.parse(latest.locked_at)) {
      latest = assessment;
    }
  }
  return latest;
}

export function diffDefinitions(
  snapshot: readonly SnapshotDefinition[],
  current: readonly Pick<LevelDefinition, "category" | "level" | "body">[],
): DefinitionChange[] {
  const agreed = new Map(snapshot.map((d) => [`${d.category}:${d.level}`, d.body]));
  const changes: DefinitionChange[] = [];
  for (const definition of current) {
    const body = agreed.get(`${definition.category}:${definition.level}`);
    if (body !== undefined && body !== definition.body) {
      changes.push({
        category: definition.category,
        level: definition.level,
        agreed: body,
        current: definition.body,
      });
    }
  }
  return changes.sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || a.level - b.level);
}
