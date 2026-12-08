import type { AstroGlobal } from "astro";
import { createClient, type TypedSupabaseClient } from "@/lib/supabase";
import { idParam } from "@/lib/schemas";
import { getProjectContext } from "@/lib/services/projects";
import type { AssessmentEntry, CategoryTarget, ProjectContext } from "@/types";
import { CATEGORIES, type Category } from "@/lib/domain";

export interface ProjectPage {
  supabase: TypedSupabaseClient;
  ctx: ProjectContext;
}

// Loads the project for a /p/[projectId] page; null means "render 404" (bad id, not a member, or no Supabase).
export async function loadProjectPage(astro: AstroGlobal): Promise<ProjectPage | null> {
  const parsed = idParam.safeParse(astro.params.projectId);
  const user = astro.locals.user;
  if (!parsed.success || !user) return null;
  const supabase = createClient(astro.request.headers, astro.cookies);
  if (!supabase) return null;
  const ctx = await getProjectContext(supabase, parsed.data, user.id);
  return ctx ? { supabase, ctx } : null;
}

export function notFound(): Response {
  return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain" } });
}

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
