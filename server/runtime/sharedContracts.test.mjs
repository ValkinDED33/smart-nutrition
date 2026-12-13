import { execFileSync } from "node:child_process";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

const prefix = "smart-nutrition-contract-runtime-";

describe("shared contracts runtime packaging", () => {
  it("copies shared contracts into the final Docker stage alongside the server", async () => {
    const dockerfile = await readFile(new URL("../../Dockerfile", import.meta.url), "utf8");
    const lines = dockerfile.split(/\r?\n/);
    const runtimeStage = lines.slice(lines.findLastIndex((line) => line.startsWith("FROM ")));
    expect(runtimeStage).toContain("COPY server ./server");
    expect(runtimeStage).toContain("COPY contracts ./contracts");
  });

  it("loads both shared runtime contracts without frontend source or development dependencies", async () => {
    const directory = await mkdtemp(join(tmpdir(), prefix));
    const target = resolve(directory);
    if (dirname(target) !== resolve(tmpdir()) || !basename(target).startsWith(prefix)) throw new Error("Unsafe contract fixture cleanup");
    try {
      await cp(new URL("../../contracts", import.meta.url), join(directory, "contracts"), { recursive: true });
      const kindsUrl = pathToFileURL(join(directory, "contracts", "assistantCompanionKinds.mjs")).href;
      const draftUrl = pathToFileURL(join(directory, "contracts", "onboardingDraft.mjs")).href;
      const result = execFileSync(process.execPath, ["--input-type=module", "-e", `
        const kinds = await import(${JSON.stringify(kindsUrl)});
        const draft = await import(${JSON.stringify(draftUrl)});
        const valid = kinds.assistantCompanionKinds.every((kind) => kinds.isAssistantCompanionKind(kind) &&
          draft.normalizeOnboardingDraftAnswers({ assistantAvatar: kind }).assistantAvatar === kind);
        if (!valid || kinds.isCatalogCompanionKind("dog") || kinds.isAssistantCompanionKind("constructor")) process.exit(1);
        console.log("shared-contracts-ok");
      `], { encoding: "utf8", timeout: 10000 });
      expect(result.trim()).toBe("shared-contracts-ok");
    } finally {
      await rm(target, { recursive: true, force: true });
    }
  });
});
