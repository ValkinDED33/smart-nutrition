import { afterEach, describe, expect, it, vi } from "vitest";
import policy from "./companionPolicyData.json" with { type: "json" };

const policyPath = "./companionPolicyData.json";
afterEach(() => { vi.doUnmock(policyPath); vi.resetModules(); });

describe("companion catalog kind contract at startup", () => {
  it.each(["unknown_kind", "dog", "constructor", "__proto__", undefined])(
    "rejects non-catalog companion kind %s before allowing any purchase",
    async (companionKind) => {
      vi.resetModules();
      const catalog = [{ ...policy.catalog[0], companionKind }, ...policy.catalog.slice(1)];
      vi.doMock(policyPath, () => ({ default: { ...policy, catalog } }));
      await expect(import("./companionProgressPolicy.mjs")).rejects.toThrow("Invalid companion policy.");
    }
  );

  it("keeps the existing catalog valid without changing prices or availability", async () => {
    vi.resetModules();
    const module = await import("./companionProgressPolicy.mjs");
    expect(module.companionCatalog).toEqual(policy.catalog);
  });
});
