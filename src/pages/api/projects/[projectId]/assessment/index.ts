import { handler, json, parseId, requireAuth } from "@/lib/api";
import { getAssessmentState } from "@/lib/services/assessments";

export const prerender = false;

export const GET = handler(async (context) => {
  const { supabase } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  return json(await getAssessmentState(supabase, projectId));
});
