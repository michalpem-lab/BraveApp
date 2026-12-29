import { defineMiddleware } from "astro:middleware";
import type { APIContext } from "astro";
import { createClient } from "@/lib/supabase";
import { describeUser, logError, shouldLogAuthError, type ErrorContext } from "@/lib/error-log";
import { renderErrorPage } from "@/lib/error-page";

const PROTECTED_ROUTES = ["/dashboard", "/projects", "/p/"];

function errorContext(context: APIContext, user: Parameters<typeof describeUser>[0]): ErrorContext {
  const projectId = context.params.projectId;
  const requestId = context.request.headers.get("cf-ray");
  return {
    source: "page",
    route: context.routePattern,
    method: context.request.method,
    ...(projectId !== undefined && { projectId }),
    ...describeUser(user),
    ...(requestId !== null && { requestId }),
  };
}

function errorResponse(request: Request, errorId: string): Response {
  const wantsHtml = (request.headers.get("accept") ?? "").includes("text/html");
  if (wantsHtml) {
    return new Response(renderErrorPage(errorId), {
      status: 500,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  return new Response(JSON.stringify({ error: "Internal server error", errorId }), {
    status: 500,
    headers: { "Content-Type": "application/json" },
  });
}

export const onRequest = defineMiddleware(async (context, next) => {
  try {
    const supabase = createClient(context.request.headers, context.cookies);

    if (supabase) {
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();
      if (shouldLogAuthError(error)) logError(error, errorContext(context, null));
      context.locals.user = user ?? null;
    } else {
      context.locals.user = null;
    }

    if (PROTECTED_ROUTES.some((route) => context.url.pathname.startsWith(route))) {
      if (!context.locals.user) {
        return context.redirect("/auth/signin");
      }
    }

    return await next();
  } catch (error) {
    // Anything that reaches here was not turned into a response by anyone, so it is logged whatever its status.
    const errorId = logError(error, errorContext(context, context.locals.user));
    return errorResponse(context.request, errorId);
  }
});
