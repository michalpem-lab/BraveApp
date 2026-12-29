import type { ClientErrorSource } from "@/lib/error-log";

export interface ClientErrorPayload {
  source: ClientErrorSource;
  message: string;
  stack?: string;
  path: string;
  projectId?: string;
}

interface ReporterOptions {
  send: (payload: ClientErrorPayload) => unknown;
  getPath: () => string;
}

const MAX_REPORTS = 5;
const MAX_MESSAGE = 500;
const MAX_STACK = 4000;
const MAX_PATH = 300;
const NOISE = [/^Script error\.?$/i, /ResizeObserver loop/i];
const PROJECT_PATH = /^\/p\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i;
const JOIN_CODE = /\/join\/[^/\s?#'")]+/g;

// A personal link code is a login, so it is replaced wherever a URL carrying it could end up.
function maskJoinCode(text: string): string {
  return text.replace(JOIN_CODE, "/join/[code]");
}

function cleanPath(raw: string): string {
  return maskJoinCode(raw.split(/[?#]/)[0] ?? "").slice(0, MAX_PATH);
}

// The first stack line is usually "Error: message", so the first frame is what tells two errors apart.
function firstFrame(stack: string | undefined): string {
  return stack?.split("\n").find((line) => /^\s*at\s|@/.test(line)) ?? "";
}

export function createReporter({ send, getPath }: ReporterOptions) {
  let reported = 0;
  const seen = new Set<string>();

  return function report(source: ClientErrorSource, message: string, stack?: string): void {
    try {
      const text = message.trim() || "Unknown error";
      if (NOISE.some((pattern) => pattern.test(text))) return;
      const key = `${text}\n${firstFrame(stack)}`;
      if (reported >= MAX_REPORTS || seen.has(key)) return;
      seen.add(key);
      reported++;

      const path = cleanPath(getPath());
      const projectId = PROJECT_PATH.exec(path)?.[1];
      const payload: ClientErrorPayload = {
        source,
        message: maskJoinCode(text).slice(0, MAX_MESSAGE),
        path,
        ...(stack !== undefined && stack.trim() !== "" && { stack: maskJoinCode(stack).slice(0, MAX_STACK) }),
        ...(projectId !== undefined && { projectId }),
      };
      // A rejected promise from send must not surface as an unhandledrejection: the reporter would report itself.
      void Promise.resolve(send(payload)).catch(() => undefined);
    } catch {
      // Reporting must never raise a new error.
    }
  };
}

function readField(value: unknown, key: string): string | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const field = (value as Record<string, unknown>)[key];
  return typeof field === "string" ? field : undefined;
}

function safeString(value: unknown): string {
  try {
    return String(value);
  } catch {
    return "Unknown error";
  }
}

function describeThrown(value: unknown, fallback?: string): { message: string; stack?: string } {
  if (value instanceof Error) {
    const stack = value.stack;
    return { message: value.message || value.name, ...(stack !== undefined && { stack }) };
  }
  const message = readField(value, "message");
  if (message !== undefined) {
    const stack = readField(value, "stack");
    return { message, ...(stack !== undefined && { stack }) };
  }
  return { message: fallback ?? safeString(value) };
}

export function installErrorReporter(): void {
  const report = createReporter({
    getPath: () => window.location.pathname,
    send: (payload) =>
      fetch("/api/client-errors", {
        method: "POST",
        keepalive: true,
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
  });

  window.addEventListener("error", (event) => {
    const thrown: unknown = event.error;
    const { message, stack } = describeThrown(thrown, event.message);
    report("error", message, stack);
  });

  window.addEventListener("unhandledrejection", (event) => {
    const { message, stack } = describeThrown(event.reason);
    report("unhandledrejection", message, stack);
  });

  // astro-island emits this instead of an error event when an island fails to load or render.
  window.addEventListener("astro:hydration-error", (event) => {
    const detail: unknown = "detail" in event ? event.detail : undefined;
    const inner: unknown = typeof detail === "object" && detail !== null && "error" in detail ? detail.error : detail;
    const { message, stack } = describeThrown(inner, "Astro island failed to hydrate");
    report("hydration", message, stack);
  });
}
