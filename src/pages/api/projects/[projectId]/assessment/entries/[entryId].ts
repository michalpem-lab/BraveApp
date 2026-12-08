import { handler, json, parseBody, parseId, requireAuth } from "@/lib/api";
import { updateAssessmentEntrySchema } from "@/lib/schemas";
import { updateEntry } from "@/lib/services/assessments";

export const prerender = false;

export const PATCH = handler(async (context) => {
  const { supabase } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  const entryId = parseId(context.params.entryId);
  const patch = await parseBody(context.request, updateAssessmentEntrySchema);
  return json(await updateEntry(supabase, projectId, entryId, patch));
});
