export type ErrorSource = "api" | "page" | "browser";
export type ErrorRole = "manager" | "member" | "signed-out";
export type ClientErrorSource = "error" | "unhandledrejection" | "hydration";

export interface ErrorContext {
  source: ErrorSource;
  route: string;
  method?: string;
  projectId?: string;
  userId?: string;
  role?: string;
  requestId?: string;
  status?: number;
  clientPath?: string;
  clientSource?: ClientErrorSource;
}

export interface ErrorLogEntry {
  level: "error";
  event: "app_error";
  errorId: string;
  source: ErrorSource;
  route: string;
  method?: string;
  projectId?: string;
  userId?: string;
  role?: string;
  requestId?: string;
  status?: number;
  clientPath?: string;
  clientSource?: ClientErrorSource;
  name: string;
  message: string;
  stack?: string;
  causeMessage?: string;
  causeCode?: string;
}

const MAX_MESSAGE = 500;
const MAX_STACK = 4000;

export function newErrorId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function describeUser(user: { id: string; is_anonymous?: boolean } | null | undefined): {
  userId?: string;
  role: ErrorRole;
} {
  if (!user) return { role: "signed-out" };
  return { userId: user.id, role: user.is_anonymous ? "member" : "manager" };
}

function truncate(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

function readString(value: unknown, key: string): string | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const field = (value as Record<string, unknown>)[key];
  return typeof field === "string" ? field : undefined;
}

function stringify(value: unknown): string {
  if (typeof value === "string") return value;
  const message = readString(value, "message");
  if (message !== undefined) return message;
  if (value === undefined || typeof value === "function" || typeof value === "symbol") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

// Only code and message of the cause are kept: Postgrest details/hint can contain row values.
function describeCause(error: unknown): { causeMessage?: string; causeCode?: string } {
  if (typeof error !== "object" || error === null || !("cause" in error)) return {};
  const cause = error.cause;
  if (cause === undefined || cause === null) return {};
  const causeMessage = typeof cause === "string" ? cause : readString(cause, "message");
  const causeCode = readString(cause, "code");
  return {
    ...(causeMessage !== undefined && { causeMessage: truncate(causeMessage, MAX_MESSAGE) }),
    ...(causeCode !== undefined && { causeCode: truncate(causeCode, MAX_MESSAGE) }),
  };
}

export function buildErrorLog(error: unknown, context: ErrorContext, errorId: string): ErrorLogEntry {
  const isError = error instanceof Error;
  const entry: ErrorLogEntry = {
    level: "error",
    event: "app_error",
    errorId,
    source: context.source,
    route: context.route,
    name: isError ? error.name : (readString(error, "name") ?? "NonError"),
    message: truncate(stringify(error), MAX_MESSAGE),
  };
  // Context fields are copied one by one so unexpected extra properties never reach the log.
  if (context.method !== undefined) entry.method = context.method;
  if (context.projectId !== undefined) entry.projectId = context.projectId;
  if (context.userId !== undefined) entry.userId = context.userId;
  if (context.role !== undefined) entry.role = context.role;
  if (context.requestId !== undefined) entry.requestId = context.requestId;
  if (context.status !== undefined) entry.status = context.status;
  if (context.clientPath !== undefined) entry.clientPath = context.clientPath;
  if (context.clientSource !== undefined) entry.clientSource = context.clientSource;
  if (isError && error.stack) entry.stack = truncate(error.stack, MAX_STACK);
  return { ...entry, ...describeCause(error) };
}

export function logError(error: unknown, context: ErrorContext): string {
  const errorId = newErrorId();
  // eslint-disable-next-line no-console -- a plain object keeps the fields indexed in Workers Logs
  console.error(buildErrorLog(error, context, errorId));
  return errorId;
}

// Expected auth results (no session, expired or invalid token) carry a 4xx status; a missing status, 0 (network
// failure) or 5xx means Supabase itself failed and the request silently continues as signed out.
export function shouldLogAuthError(error: { status?: number } | null | undefined): boolean {
  if (!error) return false;
  return error.status === undefined || error.status === 0 || error.status >= 500;
}

// Returns null (nothing logged) for expected client errors; logs everything else and returns its reference id.
export function captureThrown(error: unknown, context: ErrorContext): string | null {
  const status =
    typeof error === "object" && error !== null && "status" in error && typeof error.status === "number"
      ? error.status
      : undefined;
  if (status !== undefined && status < 500) return null;
  return logError(error, context);
}
