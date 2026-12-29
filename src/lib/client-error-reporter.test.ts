import { describe, expect, it, vi } from "vitest";
import { createReporter, type ClientErrorPayload } from "@/lib/client-error-reporter";

const PROJECT_ID = "3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b";

function setup(path = "/dashboard") {
  const send = vi.fn<(payload: ClientErrorPayload) => unknown>();
  const report = createReporter({ send, getPath: () => path });
  return { send, report };
}

function sentPayload(send: ReturnType<typeof setup>["send"], call = 0): ClientErrorPayload {
  return send.mock.calls[call][0];
}

describe("createReporter", () => {
  it("sends the schema-shaped payload", () => {
    const { send, report } = setup("/dashboard");
    report("error", "boom", "Error: boom\n    at f (app.js:1:1)");
    expect(sentPayload(send)).toEqual({
      source: "error",
      message: "boom",
      stack: "Error: boom\n    at f (app.js:1:1)",
      path: "/dashboard",
    });
  });

  it("stops after 5 reports per page load", () => {
    const { send, report } = setup();
    for (let i = 0; i < 8; i++) report("error", `failure ${i}`);
    expect(send).toHaveBeenCalledTimes(5);
  });

  it("drops duplicates with the same message and first stack frame", () => {
    const { send, report } = setup();
    const stack = (frame: string) => `Error: boom\n    at ${frame} (app.js:1:1)`;
    report("error", "boom", stack("a"));
    report("error", "boom", stack("a"));
    report("error", "boom", stack("b"));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("does not spend the cap on duplicates or noise", () => {
    const { send, report } = setup();
    for (let i = 0; i < 10; i++) report("error", "same");
    report("error", "Script error.");
    report("error", "ResizeObserver loop completed with undelivered notifications.");
    for (let i = 0; i < 4; i++) report("error", `other ${i}`);
    expect(send).toHaveBeenCalledTimes(5);
  });

  it("ignores cross-origin and ResizeObserver noise", () => {
    const { send, report } = setup();
    report("error", "Script error.");
    report("error", "ResizeObserver loop limit exceeded");
    expect(send).not.toHaveBeenCalled();
  });

  it("derives the project id from a /p/<uuid> path only", () => {
    const inProject = setup(`/p/${PROJECT_ID}/goals`);
    inProject.report("error", "boom");
    expect(sentPayload(inProject.send).projectId).toBe(PROJECT_ID);

    for (const path of ["/dashboard", "/p/not-a-uuid/goals", `/x/p/${PROJECT_ID}`]) {
      const other = setup(path);
      other.report("error", "boom");
      expect(sentPayload(other.send)).not.toHaveProperty("projectId");
    }
  });

  it("masks the personal link code and strips the query string and hash", () => {
    const code = "a".repeat(32);
    const { send, report } = setup(`/join/${code}?utm=1#frag`);
    report("error", `failed at /join/${code}`, `Error\n    at f (https://x.test/join/${code}:1:1)`);
    const payload = sentPayload(send);
    expect(payload.path).toBe("/join/[code]");
    expect(JSON.stringify(payload)).not.toContain(code);

    const withQuery = setup(`/p/${PROJECT_ID}/goals?token=secret#x`);
    withQuery.report("error", "boom");
    expect(sentPayload(withQuery.send).path).toBe(`/p/${PROJECT_ID}/goals`);
  });

  it("truncates to the schema limits", () => {
    const { send, report } = setup();
    report("error", "m".repeat(900), "s".repeat(9000));
    const payload = sentPayload(send);
    expect(payload.message).toHaveLength(500);
    expect(payload.stack).toHaveLength(4000);
  });

  it("swallows a throwing send and a rejected send", async () => {
    const throwing = setup();
    throwing.send.mockImplementation(() => {
      throw new Error("offline");
    });
    expect(() => {
      throwing.report("error", "boom");
    }).not.toThrow();

    const rejecting = setup();
    rejecting.send.mockImplementation(() => Promise.reject(new Error("offline")));
    expect(() => {
      rejecting.report("error", "boom");
    }).not.toThrow();
    await Promise.resolve();
  });
});
