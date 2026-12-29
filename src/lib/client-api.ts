export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
    readonly errorId?: string,
  ) {
    super(message);
  }
}

export async function apiFetch<T = unknown>(
  url: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const response = await fetch(url, {
    method: options.method ?? "GET",
    headers: options.body === undefined ? undefined : { "Content-Type": "application/json" },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    credentials: "same-origin",
  });
  const text = await response.text();
  const payload: unknown = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload && typeof payload.error === "string"
        ? payload.error
        : `Request failed (${response.status})`;
    const details = payload && typeof payload === "object" && "details" in payload ? payload.details : undefined;
    const errorId =
      payload && typeof payload === "object" && "errorId" in payload && typeof payload.errorId === "string"
        ? payload.errorId
        : undefined;
    throw new ApiError(response.status, errorId ? `${message} (reference: ${errorId})` : message, details, errorId);
  }
  return payload as T;
}
