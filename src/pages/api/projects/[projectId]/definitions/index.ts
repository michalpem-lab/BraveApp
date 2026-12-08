import { handler, json, parseId, requireAuth } from "@/lib/api";
import { listDefinitions } from "@/lib/services/definitions";

export const prerender = false;

export const GET = handler(async (context) => {
  const { supabase } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  return json(await listDefinitions(supabase, projectId));
});
