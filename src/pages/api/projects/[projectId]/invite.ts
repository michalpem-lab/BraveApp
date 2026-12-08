import { handler, json, parseId, requireAuth } from "@/lib/api";
import { assertManager, rotateInviteCode } from "@/lib/services/projects";

export const prerender = false;

export const POST = handler(async (context) => {
  const { supabase, user } = requireAuth(context);
  const projectId = parseId(context.params.projectId);
  await assertManager(supabase, projectId, user.id);
  const inviteCode = await rotateInviteCode(supabase, projectId);
  return json({ inviteCode });
});
