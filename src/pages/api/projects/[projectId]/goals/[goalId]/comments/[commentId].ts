import { handler, json, parseId, requireAuth } from "@/lib/api";
import { deleteComment } from "@/lib/services/goals";

export const prerender = false;

export const DELETE = handler(async (context) => {
  const { supabase } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  const goalId = parseId(context.params.goalId);
  const commentId = parseId(context.params.commentId);
  await deleteComment(supabase, projectId, goalId, commentId);
  return json({ ok: true });
});
