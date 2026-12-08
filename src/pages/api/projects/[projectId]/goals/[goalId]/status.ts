import { handler, json, parseBody, parseId, requireAuth } from "@/lib/api";
import { goalStatusSchema } from "@/lib/schemas";
import { setGoalStatus } from "@/lib/services/goals";
import { assertManager } from "@/lib/services/projects";

export const prerender = false;

export const PUT = handler(async (context) => {
  const { supabase, user } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  const goalId = parseId(context.params.goalId);
  const { status } = await parseBody(context.request, goalStatusSchema);
  await assertManager(supabase, projectId, user.id);
  return json(await setGoalStatus(supabase, projectId, goalId, status));
});
