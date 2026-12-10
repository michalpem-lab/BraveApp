import { handler, json, parseBody, parseId, requireAuth } from "@/lib/api";
import { addMembersSchema } from "@/lib/schemas";
import { addMembers, listRoster } from "@/lib/services/members";
import { assertManager } from "@/lib/services/projects";

export const prerender = false;

// The roster with personal link codes is the manager's view only.
export const GET = handler(async (context) => {
  const { supabase, user } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  await assertManager(supabase, projectId, user.id);
  return json(await listRoster(supabase, projectId));
});

export const POST = handler(async (context) => {
  const { supabase, user } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  const { names } = await parseBody(context.request, addMembersSchema);
  await assertManager(supabase, projectId, user.id);
  await addMembers(supabase, projectId, names);
  return json(await listRoster(supabase, projectId), 201);
});
