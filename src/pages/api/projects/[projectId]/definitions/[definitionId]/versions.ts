import { handler, json, parseId, requireAuth } from "@/lib/api";
import { listDefinitionVersions } from "@/lib/services/definitions";

export const prerender = false;

export const GET = handler(async (context) => {
  const { supabase } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  const definitionId = parseId(context.params.definitionId);
  return json(await listDefinitionVersions(supabase, projectId, definitionId));
});
