import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildErrorLog,
  captureThrown,
  describeUser,
  newErrorId,
  shouldLogAuthError,
  type ErrorContext,
} from "@/lib/error-log";

const context: ErrorContext = { source: "api", route: "/api/projects/[projectId]/goals" };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("newErrorId", () => {
  it("returns 8 lowercase hex characters, different on each call", () => {
    const ids = Array.from({ length: 5 }, () => newErrorId());
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}$/);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("describeUser", () => {
  it("maps email users to manager and anonymous users to member", () => {
    expect(describeUser({ id: "u1" })).toEqual({ userId: "u1", role: "manager" });
    expect(describeUser({ id: "u2", is_anonymous: false })).toEqual({ userId: "u2", role: "manager" });
    expect(describeUser({ id: "u3", is_anonymous: true })).toEqual({ userId: "u3", role: "member" });
  });

  it("treats a missing user as signed out without a user id", () => {
    expect(describeUser(null)).toEqual({ role: "signed-out" });
    expect(describeUser(undefined)).toEqual({ role: "signed-out" });
  });
});

describe("buildErrorLog", () => {
  it("emits a flat entry with the context fields", () => {
    const entry = buildErrorLog(
      new Error("boom"),
      {
        source: "api",
        route: "/api/projects/[projectId]/goals",
        method: "POST",
        projectId: "p1",
        userId: "u1",
        role: "manager",
        requestId: "ray-1",
        status: 500,
      },
      "abcd1234",
    );
    expect(entry).toMatchObject({
      level: "error",
      event: "app_error",
      errorId: "abcd1234",
      source: "api",
      route: "/api/projects/[projectId]/goals",
      method: "POST",
      projectId: "p1",
      userId: "u1",
      role: "manager",
      requestId: "ray-1",
      status: 500,
      name: "Error",
      message: "boom",
    });
    expect(entry.stack).toContain("boom");
  });

  it("carries the browser path and event source", () => {
    const entry = buildErrorLog(
      new Error("boom"),
      { source: "browser", route: "/api/client-errors", clientPath: "/p/1", clientSource: "hydration" },
      "abcd1234",
    );
    expect(entry).toMatchObject({ source: "browser", clientPath: "/p/1", clientSource: "hydration" });
  });

  it("only contains known keys and ignores unexpected context properties", () => {
    const leaky = { ...context, email: "a@b.c", body: "secret", headers: { cookie: "x" } } as ErrorContext;
    const entry = buildErrorLog("plain", leaky, "abcd1234");
    expect(Object.keys(entry).sort()).toEqual(["errorId", "event", "level", "message", "name", "route", "source"]);
  });

  it("truncates the message and the stack", () => {
    const error = new Error("m".repeat(900));
    error.stack = "s".repeat(9000);
    const entry = buildErrorLog(error, context, "abcd1234");
    expect(entry.message).toHaveLength(500);
    expect(entry.stack).toHaveLength(4000);
  });

  it("keeps only code and message of the cause", () => {
    const cause = { code: "XX000", message: "db exploded", details: "Key (email)=(a@b.c)", hint: "row value" };
    const entry = buildErrorLog(new Error("Unexpected database error", { cause }), context, "abcd1234");
    expect(entry.causeMessage).toBe("db exploded");
    expect(entry.causeCode).toBe("XX000");
    expect(JSON.stringify(entry)).not.toContain("a@b.c");
    expect(JSON.stringify(entry)).not.toContain("row value");
  });

  it("stringifies non-Error values safely", () => {
    expect(buildErrorLog("just text", context, "abcd1234")).toMatchObject({ name: "NonError", message: "just text" });
    expect(buildErrorLog({ a: 1 }, context, "abcd1234").message).toBe('{"a":1}');
    expect(buildErrorLog(undefined, context, "abcd1234").message).toBe("undefined");
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(buildErrorLog(circular, context, "abcd1234").message).toBe("[object Object]");
  });
});

describe("shouldLogAuthError", () => {
  it("skips a missing error and expected 4xx results", () => {
    expect(shouldLogAuthError(null)).toBe(false);
    expect(shouldLogAuthError(undefined)).toBe(false);
    expect(shouldLogAuthError({ status: 400 })).toBe(false);
    expect(shouldLogAuthError({ status: 401 })).toBe(false);
    expect(shouldLogAuthError({ status: 499 })).toBe(false);
  });

  it("logs a missing status, a network failure and server errors", () => {
    expect(shouldLogAuthError({})).toBe(true);
    expect(shouldLogAuthError({ status: 0 })).toBe(true);
    expect(shouldLogAuthError({ status: 500 })).toBe(true);
    expect(shouldLogAuthError({ status: 503 })).toBe(true);
  });
});

describe("captureThrown", () => {
  it("ignores errors below 500", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(captureThrown({ status: 404 }, context)).toBeNull();
    expect(captureThrown({ status: 499 }, context)).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it.each([
    ["status 500", { status: 500, message: "db" }],
    ["status 503", { status: 503, message: "down" }],
    ["plain Error", new Error("boom")],
    ["string", "oops"],
    ["undefined", undefined],
  ])("logs %s once and returns its id", (_label, error) => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const id = captureThrown(error, context);
    expect(id).toMatch(/^[0-9a-f]{8}$/);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]?.[0]).toMatchObject({ event: "app_error", errorId: id });
  });
});
