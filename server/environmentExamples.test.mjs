import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const backendEnvExampleFile = "render.env.example";
const envExampleFiles = [backendEnvExampleFile, "vercel.env.example"];

const readProjectFile = (fileName) =>
  readFileSync(path.join(rootDir, fileName), "utf8");

const realProviderSecretPatterns = [
  /(?:^|\n)SMART_NUTRITION_RESEND_API_KEY=re_[A-Za-z0-9_-]{20,}(?:\n|$)/,
  /(?:^|\n)SMART_NUTRITION_BREVO_API_KEY=xkeysib-[A-Za-z0-9_-]{20,}(?:\n|$)/,
  /(?:^|\n)SMART_NUTRITION_OPENROUTER_API_KEY=sk-or-[A-Za-z0-9_-]{20,}(?:\n|$)/,
  /(?:^|\n)SMART_NUTRITION_GROQ_API_KEY=gsk_[A-Za-z0-9_-]{20,}(?:\n|$)/,
  /(?:^|\n)SMART_NUTRITION_GOOGLE_API_KEY=AIza[A-Za-z0-9_-]{20,}(?:\n|$)/,
  /(?:^|\n)SMART_NUTRITION_ASSISTANT_API_KEY=sk-[A-Za-z0-9_-]{20,}(?:\n|$)/,
];

const uniqueSecretKeys = [
  "SMART_NUTRITION_JWT_SECRET",
  "SMART_NUTRITION_RESEND_API_KEY",
  "SMART_NUTRITION_BREVO_API_KEY",
  "SMART_NUTRITION_ASSISTANT_API_KEY",
  "SMART_NUTRITION_OPENROUTER_API_KEY",
  "SMART_NUTRITION_GROQ_API_KEY",
  "SMART_NUTRITION_GOOGLE_API_KEY",
  "SMART_NUTRITION_NVIDIA_API_KEY",
  "SMART_NUTRITION_CLOUDFLARE_API_TOKEN",
  "SMART_NUTRITION_CLOUDFLARE_ACCOUNT_ID",
  "SMART_NUTRITION_DATABASE_URL",
  "SMART_NUTRITION_MONGO_URI",
  "SMART_NUTRITION_REDIS_URL",
];

describe("environment example files", () => {
  it("keeps new optional provider credentials empty and documents the pinned sensitivity policy", () => {
    const source = readProjectFile(backendEnvExampleFile);
    for (const name of ["SMART_NUTRITION_NVIDIA_API_KEY", "SMART_NUTRITION_CLOUDFLARE_API_TOKEN", "SMART_NUTRITION_CLOUDFLARE_ACCOUNT_ID"]) {
      expect(source).toMatch(new RegExp(`^${name}=\\r?$`, "m"));
    }
    expect(source).toContain("SMART_NUTRITION_ASSISTANT_SENSITIVE_PROVIDERS=google,groq");
    expect(source).toContain("SMART_NUTRITION_NVIDIA_MODEL=nvidia/nemotron-3.5-super-vl-120b-a12b");
    expect(source).toContain("SMART_NUTRITION_CLOUDFLARE_MODEL=@cf/qwen/qwen3.8-27b");
  });

  it("do not contain real-looking provider secrets", () => {
    for (const fileName of envExampleFiles) {
      const source = readProjectFile(fileName);

      for (const pattern of realProviderSecretPatterns) {
        expect(source, `${fileName} contains a real-looking secret`).not.toMatch(
          pattern,
        );
      }
    }
  });

  it("define sensitive backend keys at most once in the backend env example", () => {
    const source = readProjectFile(backendEnvExampleFile);

    for (const key of uniqueSecretKeys) {
      const assignments = source.match(new RegExp(`^${key}=`, "gm")) ?? [];

      expect(
        assignments.length,
        `${key} is duplicated in ${backendEnvExampleFile}`,
      ).toBeLessThanOrEqual(1);
    }
  });
});
