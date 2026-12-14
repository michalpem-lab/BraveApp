import { CATEGORIES, type Category } from "@/lib/domain";
import type { AssessmentEntry, CategoryTarget } from "@/types";

// Client-safe (no server imports): used by Astro pages and by React islands in the browser bundle.
export function categoryTargets(entries: readonly AssessmentEntry[]): Record<Category, CategoryTarget> {
  return Object.fromEntries(
    CATEGORIES.map((category) => {
      const entry = entries.find((e) => e.category === category);
      return [
        category,
        {
          current: entry?.current_level ?? null,
          target: entry?.target_level ?? null,
          description: entry?.target_description ?? "",
        },
      ];
    }),
  ) as Record<Category, CategoryTarget>;
}
