import { handler, json, parseBody, parseId, requireAuth } from "@/lib/api";
import { commentSchema } from "@/lib/schemas";
import { addComment } from "@/lib/services/goals";

export const prerender = false;

export const POST = handler(async (context) => {
  const { supabase } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  const goalId = parseId(context.params.goalId);
  const input = await parseBody(context.request, commentSchema);
  return json(await addComment(supabase, projectId, goalId, input), 201);
});
