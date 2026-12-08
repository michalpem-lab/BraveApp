import { handler, json, parseBody, requireAuth } from "@/lib/api";
import { createProjectSchema } from "@/lib/schemas";
import { createProject, listProjects } from "@/lib/services/projects";

export const prerender = false;

export const GET = handler(async (context) => {
  const { supabase } = requireAuth(context);
  return json(await listProjects(supabase));
});

export const POST = handler(async (context) => {
  const { supabase } = requireAuth(context);
  const input = await parseBody(context.request, createProjectSchema);
  const id = await createProject(supabase, input);
  return json({ id }, 201);
});
