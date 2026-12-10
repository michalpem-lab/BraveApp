import { handler, HttpError, json, parseBody } from "@/lib/api";
import { createClient } from "@/lib/supabase";
import { joinProjectSchema } from "@/lib/schemas";
import { claimMember } from "@/lib/services/projects";

export const prerender = false;

// Team members join through their personal link without a login form: an anonymous Supabase session is created
// when the browser has none, then the link's roster entry is bound to that session (one device at a time).
export const POST = handler(async (context) => {
  const { code } = await parseBody(context.request, joinProjectSchema);
  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) throw new HttpError(503, "Supabase is not configured");

  if (!context.locals.user) {
    const { error } = await supabase.auth.signInAnonymously();
    if (error) throw new HttpError(error.status ?? 400, `Could not start a session: ${error.message}`);
  }

  const projectId = await claimMember(supabase, code);
  return json({ projectId });
});
