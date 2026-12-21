import { handler, json, parseBody, parseId, requireAuth } from "@/lib/api";
import { updateDefinitionSchema } from "@/lib/schemas";
import { updateDefinition } from "@/lib/services/definitions";

export const prerender = false;

export const PATCH = handler(async (context) => {
  const { supabase } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  const definitionId = parseId(context.params.definitionId);
  const { body, expectedUpdatedAt } = await parseBody(context.request, updateDefinitionSchema);
  return json(await updateDefinition(supabase, projectId, definitionId, body, expectedUpdatedAt));
});
