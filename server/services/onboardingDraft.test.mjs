import { mkdtemp, rm } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { normalizeOnboardingDraft, normalizeOnboardingDraftAnswers } from "../../contracts/onboardingDraft.mjs";
import { createSqliteStorage } from "../storage/sqlite.mjs";
import { createStateRepository } from "../repositories/stateRepository.mjs";
import { createStateService } from "./stateService.mjs";
import { withCanonicalAssistantProfile, assistantProfileMemoryView, loadCanonicalAssistantProfile } from "./ai/assistantProfileContext.mjs";

const user = { id: "onboarding-a", name: "Existing name", email: "onboarding-a@example.test", age: 30, height: 175, weight: 70, gender: "male", goal: "maintain", activity: "moderate", role: "USER", emailVerified: true, passwordHash: "synthetic", passwordSalt: "synthetic", passwordVersion: 1, createdAt: "2026-11-17T12:00:00.000Z" };
const draft = { ownerUserId: user.id, step: "women-health", updatedAt: "2026-11-17T12:00:00.000Z", answers: {
  name: "Private draft name", personality: "scientific", assistantName: "Chosen helper", gender: "female", womenHealthMode: "pregnant", pregnancyWeek: 12, pregnancyDay: 3,
  dueDate: "2027-05-25", doctorConfirmed: true, womenHealthNotes: "Synthetic private note", mainFrictions: ["low_energy", "evening_snacking"], motivationStyles: ["direct", "gentle"], supportNote: "Synthetic support note",
} };
let directory, config, storage, service;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "smart-nutrition-onboarding-test-"));
  config = { dataDir: directory, sqlitePath: join(directory, "qa.sqlite"), legacyJsonPath: join(directory, "legacy.json"), backupDir: join(directory, "backups"), backupIntervalMs: 60000, maxBackupFilesPerUser: 2 };
  storage = await createSqliteStorage(config); storage.insertUser(user);
  service = createStateService({ stateRepository: createStateRepository(storage) });
});
afterEach(async () => {
  storage?.close();
  if (!directory || dirname(resolve(directory)) !== resolve(tmpdir()) || !basename(directory).startsWith("smart-nutrition-onboarding-test-")) throw new Error("Unsafe QA cleanup");
  await rm(directory, { recursive: true, force: true });
});

describe("onboarding draft canonical persistence and privacy", () => {
  it("normalizes bounded partial answers without fabricating values for invalid input", () => {
    expect(normalizeOnboardingDraftAnswers({ name: "x".repeat(80), age: 2, weight: "70", pregnancyWeek: 99, dueDate: "2026-02-31", motivationStyles: ["direct", "direct", "unknown"], unknown: "private" })).toEqual({ name: "x".repeat(60), motivationStyles: ["direct"] });
    expect(normalizeOnboardingDraft({ ...draft, step: "../../admin" })).toBeNull();
    expect(normalizeOnboardingDraft(draft, "another-user")).toBeNull();
  });
  it("survives a real storage close/reopen while leaving finalized data and AI context untouched", async () => {
    const before = await service.getProfileState(user);
    await service.saveProfileState(user, { ...before, onboardingDraft: draft });
    storage.close(); storage = await createSqliteStorage(config); service = createStateService({ stateRepository: createStateRepository(storage) });
    const restored = await service.getProfileState(user);
    expect(restored.onboardingDraft.answers).toEqual(draft.answers);
    expect(restored.assistant).toEqual(before.assistant);
    expect(restored.womenHealth).toEqual(before.womenHealth);
    expect(storage.findUserById(user.id).name).toBe(user.name);
    expect(JSON.stringify(withCanonicalAssistantProfile({}, restored, user))).not.toContain("Synthetic private note");
    expect(JSON.stringify(assistantProfileMemoryView(restored))).not.toContain("Synthetic support note");
    expect(await loadCanonicalAssistantProfile(service, user)).not.toHaveProperty("onboardingDraft");
    expect((await service.getProfileState(user)).onboardingDraft.answers).toEqual(draft.answers);
  });
  it("refuses a foreign draft on profile, full snapshot and combined save boundaries", async () => {
    const profile = await service.getProfileState(user), foreign = { ...draft, ownerUserId: "other-account" };
    await expect(service.saveProfileState(user, { ...profile, onboardingDraft: foreign })).rejects.toMatchObject({ code: "INVALID_PROFILE_STATE" });
    const snapshot = await service.getSnapshot(user);
    await expect(service.saveSnapshot(user, { ...snapshot, profile: { ...profile, onboardingDraft: foreign } })).rejects.toMatchObject({ code: "INVALID_PROFILE_STATE" });
    await expect(service.saveProfileStateWithUser(user, { ...profile, onboardingDraft: foreign }, user)).rejects.toMatchObject({ code: "INVALID_PROFILE_STATE" });
    expect((await service.getProfileState(user)).onboardingDraft).toBeNull();
  });
  it("clears the draft atomically at completion and refuses stale resurrection", async () => {
    const initial = await service.getProfileState(user);
    await service.saveProfileState(user, { ...initial, onboardingDraft: draft });
    const profile = await service.getProfileState(user);
    const completed = { ...profile, assistant: { ...profile.assistant, onboarding: { ...profile.assistant.onboarding, completedAt: "2026-11-17T12:00:00.000Z" } } };
    await service.saveProfileStateWithUser(user, completed, { ...user, name: "Confirmed name" });
    expect((await service.getProfileState(user)).onboardingDraft).toBeNull();
    await expect(service.saveProfileState(user, { ...initial, onboardingDraft: draft })).rejects.toMatchObject({ code: "STATE_CONFLICT" });
    expect(storage.findUserById(user.id).name).toBe("Confirmed name");
  });
  it("retains the original draft and user if completion fails inside the transaction", async () => {
    const initial = await service.getProfileState(user);
    await service.saveProfileState(user, { ...initial, onboardingDraft: draft });
    const database = new DatabaseSync(config.sqlitePath);
    try {
      database.exec("CREATE TRIGGER qa_fail_profile BEFORE UPDATE ON profile_states BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END");
      const completed = { ...initial, onboardingDraft: null, assistant: { ...initial.assistant, onboarding: { ...initial.assistant.onboarding, completedAt: "2026-11-17T12:00:00.000Z" } } };
      await expect(service.saveProfileStateWithUser(user, completed, { ...user, name: "Must roll back" })).rejects.toThrow();
      expect(storage.findUserById(user.id).name).toBe(user.name);
      expect((await service.getProfileState(user)).onboardingDraft.answers).toEqual(draft.answers);
      expect((await service.getProfileState(user)).assistant.onboarding.completedAt).toBeNull();
    } finally { database.close(); }
  });
  it("rejects a stale concurrent draft version on an independent SQLite connection", async () => {
    const initial = await service.getProfileState(user);
    await service.saveProfileState(user, { ...initial, onboardingDraft: draft });
    const second = await createSqliteStorage(config);
    try {
      const version = storage.getSnapshotMetaByUserId(user.id).updatedAt;
      const saved = await service.getProfileState(user);
      await service.saveProfileState(user, { ...saved, onboardingDraft: { ...draft, answers: { ...draft.answers, name: "First writer" } } }, { baseVersion: version });
      expect(() => second.upsertProfileState(user.id, { ...saved, onboardingDraft: draft }, { baseVersion: version })).toThrow();
      expect((await service.getProfileState(user)).onboardingDraft.answers.name).toBe("First writer");
    } finally { second.close(); }
  });
});
