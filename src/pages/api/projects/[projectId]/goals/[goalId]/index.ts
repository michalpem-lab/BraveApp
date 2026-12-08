import { handler, HttpError, json, parseBody, parseId, requireAuth } from "@/lib/api";
import { updateGoalSchema } from "@/lib/schemas";
import { deleteGoal, getGoalDetail, updateGoal } from "@/lib/services/goals";
import { assertManager } from "@/lib/services/projects";

export const prerender = false;

export const GET = handler(async (context) => {
  const { supabase } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  const goalId = parseId(context.params.goalId);
  const detail = await getGoalDetail(supabase, projectId, goalId);
  if (!detail) throw new HttpError(404, "Goal not found");
  return json(detail);
});

// Edits SMART fields and owner; status and rank have dedicated manager-only routes.
export const PATCH = handler(async (context) => {
  const { supabase } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  const goalId = parseId(context.params.goalId);
  const input = await parseBody(context.request, updateGoalSchema);
  return json(await updateGoal(supabase, projectId, goalId, input));
});

export const DELETE = handler(async (context) => {
  const { supabase, user } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  const goalId = parseId(context.params.goalId);
  await assertManager(supabase, projectId, user.id);
  await deleteGoal(supabase, projectId, goalId);
  return json({ ok: true });
});
