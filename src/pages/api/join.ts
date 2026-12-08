import { handler, HttpError, json, parseBody } from "@/lib/api";
import { createClient } from "@/lib/supabase";
import { joinProjectSchema } from "@/lib/schemas";
import { joinProject } from "@/lib/services/projects";

export const prerender = false;

// Team members join without a login form: an anonymous Supabase session is created on first join.
export const POST = handler(async (context) => {
  const input = await parseBody(context.request, joinProjectSchema);
  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) throw new HttpError(503, "Supabase is not configured");

  if (!context.locals.user) {
    const { error } = await supabase.auth.signInAnonymously({ options: { data: { display_name: input.displayName } } });
    if (error) throw new HttpError(error.status ?? 400, `Could not start a session: ${error.message}`);
  }

  const projectId = await joinProject(supabase, input);
  return json({ projectId });
});
