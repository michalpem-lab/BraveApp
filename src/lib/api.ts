import type { APIContext } from "astro";
import type { z } from "astro/zod";
import type { User } from "@supabase/supabase-js";
import { createClient, type TypedSupabaseClient } from "@/lib/supabase";
import { idParam } from "@/lib/schemas";
import { captureThrown, describeUser, logError, type ErrorContext } from "@/lib/error-log";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
    cause?: unknown,
  ) {
    super(message, cause === undefined ? undefined : { cause });
  }
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

interface PostgrestLikeError {
  code?: string;
  message: string;
}

const PG_STATUS: Record<string, number> = {
  "42501": 403, // insufficient_privilege (RLS + manager-only triggers)
  P0002: 404, // no_data_found
  "23503": 400, // foreign_key_violation (e.g. owner not a member)
  "23505": 409, // unique_violation
  "23514": 400, // check_violation
  "22023": 400, // invalid_parameter_value
  "22P02": 400, // invalid_text_representation
  PGRST116: 404, // .single() found no row (RLS-hidden or missing)
};

export function fromPostgrest(error: PostgrestLikeError): HttpError {
  const status = (error.code ? PG_STATUS[error.code] : undefined) ?? 500;
  return status === 500
    ? new HttpError(status, "Unexpected database error", undefined, error)
    : new HttpError(status, error.message);
}

export async function parseBody<S extends z.ZodType>(request: Request, schema: S): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new HttpError(400, "Request body must be JSON");
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new HttpError(400, result.error.issues[0]?.message ?? "Invalid input", result.error.issues);
  }
  return result.data;
}

export function parseId(value: string | undefined): string {
  const result = idParam.safeParse(value);
  if (!result.success) throw new HttpError(404, "Not found");
  return result.data;
}

export interface AuthedContext {
  supabase: TypedSupabaseClient;
  user: User;
}

export function requireAuth(context: APIContext): AuthedContext {
  const supabase = createClient(context.request.headers, context.cookies);
  if (!supabase) throw new HttpError(503, "Supabase is not configured");
  const user = context.locals.user;
  if (!user) throw new HttpError(401, "Not signed in");
  return { supabase, user };
}

function errorContext(context: APIContext, status?: number): ErrorContext {
  const projectId = context.params.projectId;
  const requestId = context.request.headers.get("cf-ray");
  return {
    source: "api",
    route: context.routePattern,
    method: context.request.method,
    ...(projectId !== undefined && { projectId }),
    ...describeUser(context.locals.user),
    ...(requestId !== null && { requestId }),
    ...(status !== undefined && { status }),
  };
}

// Wraps a route so thrown HttpErrors become JSON error responses; every 5xx is logged and carries an errorId.
export function handler(fn: (context: APIContext) => Promise<Response>) {
  return async (context: APIContext): Promise<Response> => {
    try {
      return await fn(context);
    } catch (error) {
      if (error instanceof HttpError) {
        const errorId = captureThrown(error, errorContext(context, error.status));
        const body = { error: error.message, details: error.details, ...(errorId !== null && { errorId }) };
        return json(body, error.status);
      }
      const errorId = logError(error, errorContext(context));
      return json({ error: "Internal server error", errorId }, 500);
    }
  };
}
