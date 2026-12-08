import { handler, json, parseBody, parseId, requireAuth } from "@/lib/api";
import { lockAssessmentSchema } from "@/lib/schemas";
import { lockAssessment } from "@/lib/services/assessments";
import { assertManager } from "@/lib/services/projects";

export const prerender = false;

export const POST = handler(async (context) => {
  const { supabase, user } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  const { assessmentId } = await parseBody(context.request, lockAssessmentSchema);
  await assertManager(supabase, projectId, user.id);
  const nextDraftId = await lockAssessment(supabase, projectId, assessmentId);
  return json({ nextDraftId });
});
