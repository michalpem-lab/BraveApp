import { handler, json, parseBody, parseId, requireAuth } from "@/lib/api";
import { renameMemberSchema } from "@/lib/schemas";
import { assertMemberInProject, removeMember, renameMember } from "@/lib/services/members";
import { assertManager } from "@/lib/services/projects";

export const prerender = false;

export const PATCH = handler(async (context) => {
  const { supabase, user } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  const memberId = parseId(context.params.memberId);
  const { displayName } = await parseBody(context.request, renameMemberSchema);
  await assertManager(supabase, projectId, user.id);
  await assertMemberInProject(supabase, projectId, memberId);
  await renameMember(supabase, memberId, displayName);
  return json({ ok: true });
});

// Soft removal: their goals become unassigned and their past contributions keep their name.
export const DELETE = handler(async (context) => {
  const { supabase, user } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  const memberId = parseId(context.params.memberId);
  await assertManager(supabase, projectId, user.id);
  await assertMemberInProject(supabase, projectId, memberId);
  await removeMember(supabase, memberId);
  return json({ ok: true });
});
