import { handler, json, parseId, requireAuth } from "@/lib/api";
import { assertMemberInProject, resetMemberLink } from "@/lib/services/members";
import { assertManager } from "@/lib/services/projects";

export const prerender = false;

// Issues a new personal link; the old one stops working and the person's device is signed out of the project.
export const POST = handler(async (context) => {
  const { supabase, user } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  const memberId = parseId(context.params.memberId);
  await assertManager(supabase, projectId, user.id);
  await assertMemberInProject(supabase, projectId, memberId);
  return json({ code: await resetMemberLink(supabase, memberId) });
});
