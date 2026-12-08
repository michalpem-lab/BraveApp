import { handler, json, parseBody, parseId, requireAuth } from "@/lib/api";
import { reorderGoalsSchema } from "@/lib/schemas";
import { reorderGoals } from "@/lib/services/goals";
import { assertManager } from "@/lib/services/projects";

export const prerender = false;

export const PUT = handler(async (context) => {
  const { supabase, user } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  const { goalIds } = await parseBody(context.request, reorderGoalsSchema);
  await assertManager(supabase, projectId, user.id);
  await reorderGoals(supabase, projectId, goalIds);
  return json({ ok: true });
});
