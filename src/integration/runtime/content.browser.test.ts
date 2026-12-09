// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { sanitizeHtml } from "./content";

describe("browser HTML sanitization", () => {
  it("removes executable elements, event handlers and JavaScript URLs", () => {
    const result = document.createElement("div");
    result.innerHTML = sanitizeHtml('<p onclick="alert(1)">Hello</p><script>alert(1)</script><iframe src="/private"></iframe><img src="/image.png" onerror="alert(1)"><a href="javascript:alert(1)">Open</a>');
    expect(result.querySelector("script,iframe")).toBeNull();
    expect(result.querySelector("[onclick],[onerror]")).toBeNull();
    expect(result.querySelector("a")?.getAttribute("href")).toBeNull();
    expect(result.textContent).toBe("HelloOpen");
  });

  it("preserves safe formatting and internal navigation", () => {
    const result = document.createElement("div");
    result.innerHTML = sanitizeHtml('<p><strong>Daily summary</strong> <a href="/progress?section=body">Progress</a></p>');
    expect(result.querySelector("strong")?.textContent).toBe("Daily summary");
    expect(result.querySelector("a")?.getAttribute("href")).toBe("/progress?section=body");
  });

  it("retains the existing caller-supplied configuration contract", () => {
    const result = document.createElement("div");
    result.innerHTML = sanitizeHtml("<p>Daily <strong>summary</strong></p>", { FORBID_TAGS: ["strong"] });
    expect(result.querySelector("strong")).toBeNull();
    expect(result.querySelector("p")?.textContent).toBe("Daily summary");
  });
});
