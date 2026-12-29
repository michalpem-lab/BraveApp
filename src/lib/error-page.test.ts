import { describe, expect, it } from "vitest";
import { renderErrorPage } from "@/lib/error-page";

describe("renderErrorPage", () => {
  it("shows the reference when the id is valid", () => {
    const html = renderErrorPage("abcd1234");
    expect(html).toContain("Something went wrong");
    expect(html).toContain("Reference: <code>abcd1234</code>");
    expect(html).toContain('href="/dashboard"');
  });

  it.each(["<script>alert(1)</script>", "abcd123", "ABCD1234", "abcd1234x", ""])("omits the invalid id %j", (id) => {
    const html = renderErrorPage(id);
    expect(html).not.toContain("Reference:");
    if (id !== "") expect(html).not.toContain(id);
  });

  it("is self-contained", () => {
    const html = renderErrorPage("abcd1234");
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<link");
    expect(html).not.toContain("src=");
  });
});
