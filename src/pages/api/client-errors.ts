import { handler, HttpError, json, parseBody, requireAuth } from "@/lib/api";
import { describeUser, logError } from "@/lib/error-log";
import { clientErrorSchema } from "@/lib/schemas";
import { assertMember } from "@/lib/services/projects";

export const prerender = false;

// Browser errors from signed-in pages. Anyone can get an anonymous session (/api/join signs in before it checks the
// link code), so an anonymous reporter must prove membership of the project it names; nothing is logged otherwise.
export const POST = handler(async (context) => {
  const { supabase, user } = requireAuth(context);
  const { source, message, stack, path, projectId } = await parseBody(context.request, clientErrorSchema);

  if (user.is_anonymous) {
    if (projectId === undefined) throw new HttpError(400, "projectId is required");
    await assertMember(supabase, projectId);
  }

  // The payload's stack replaces the server-side one, which would point at this route instead of the browser code.
  const error = new Error(message);
  if (stack !== undefined) error.stack = stack;
  else delete error.stack;

  const requestId = context.request.headers.get("cf-ray");
  const errorId = logError(error, {
    source: "browser",
    route: "/api/client-errors",
    clientSource: source,
    clientPath: path,
    ...(projectId !== undefined && { projectId }),
    ...describeUser(user),
    ...(requestId !== null && { requestId }),
  });
  return json({ errorId }, 201);
});
