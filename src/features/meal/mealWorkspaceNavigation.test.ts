import { describe, expect, it } from "vitest";
import { isDirectMealCapture, resolveMealWorkspaceSection } from "./foodCommandCenterModel";

describe("meal deep-link destinations", () => {
  it.each([["mode=photo", true], ["mode=barcode", true], ["section=day&mode=photo", false], ["section=history&mode=barcode", false]])("keeps capture visibility consistent for %s", (query, expected) => {
    const params = new URLSearchParams(String(query));
    expect(isDirectMealCapture(resolveMealWorkspaceSection(params, true), params.get("mode") ?? "search")).toBe(expected);
  });
  it.each([
    ["mode=photo", "add"], ["mode=search", "add"], ["mode=barcode", "scan"],
    ["section=history", "history"], ["section=day&mode=photo", "day"], ["section=add&mealType=dinner", "add"],
    ["focus=protein", "add"], ["suggestion=yogurt", "add"], ["section=unknown", "day"],
  ])("opens %s at %s on mobile", (query, expected) => {
    expect(resolveMealWorkspaceSection(new URLSearchParams(query), true)).toBe(expected);
  });
  it("preserves the compact mobile overview and desktop add default without a deep link", () => {
    expect(resolveMealWorkspaceSection(new URLSearchParams(), true)).toBe("day");
    expect(resolveMealWorkspaceSection(new URLSearchParams(), false)).toBe("add");
  });
});
