import { handler, json, parseBody, parseId, requireAuth } from "@/lib/api";
import { createGoalSchema } from "@/lib/schemas";
import { createGoal, listGoals } from "@/lib/services/goals";
import { assertMember } from "@/lib/services/projects";

export const prerender = false;

export const GET = handler(async (context) => {
  const { supabase } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  return json(await listGoals(supabase, projectId));
});

export const POST = handler(async (context) => {
  const { supabase } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  const input = await parseBody(context.request, createGoalSchema);
  await assertMember(supabase, projectId);
  return json(await createGoal(supabase, projectId, input), 201);
});
