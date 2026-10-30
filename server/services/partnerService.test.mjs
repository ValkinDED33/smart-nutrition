import { describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createPartnerService } from "./partnerService.mjs";
import { createSqliteStorage } from "../storage/sqlite.mjs";
import { createInitialProfileState } from "../lib/domain.mjs";

const createUser = (id, name) => ({
  id,
  name,
  email: `${id}@smart.test`,
  role: "USER",
});

const createProfile = (overrides = {}) => ({
  dailyCalories: 2000,
  womenHealth: {
    mode: "pregnant",
    pregnancyWeek: 20,
    pregnancyDay: 3,
    dueDate: "2026-11-20",
    lastPeriodStartDate: "2026-02-13",
    doctorConfirmed: true,
    notes: "Private clinician note",
    updatedAt: "2026-07-10T12:00:00.000Z",
  },
  partnerSharing: {
    invites: [],
    links: [],
  },
  weightHistory: [{ date: "2026-07-10T12:00:00.000Z", weight: 67 }],
  ...overrides,
});

const createFixture = () => {
  const owner = createUser("owner-1", "Anna");
  const partner = createUser("partner-1", "Igor");
  const profiles = new Map([
    [owner.id, createProfile()],
    [partner.id, createProfile({ womenHealth: { mode: "none" } })],
  ]);
  const authRepository = {
    listUsers: vi.fn(async () => [owner, partner]),
    findUserById: vi.fn(async (userId) => (userId === owner.id ? owner : partner)),
    createAuditLog: vi.fn(async () => null),
  };
  const stateRepository = {
    getProfileStateByUserId: vi.fn(async (userId) => profiles.get(userId) ?? null),
    upsertProfileState: vi.fn(async (userId, profileState) => {
      profiles.set(userId, profileState);
      return profileState;
    }),
  };
  const emailService = {
    sendPartnerInviteEmail: vi.fn(async () => ({
      ok: true,
      messageId: "partner-email-1",
    })),
  };
  const service = createPartnerService({
    authRepository,
    stateRepository,
    emailService,
    config: {
      jwtSecret: "x".repeat(48),
      appBaseUrl: "https://smart-nutrition.club",
    },
  });

  return {
    authRepository,
    emailService,
    owner,
    partner,
    profiles,
    service,
    stateRepository,
  };
};

describe("partnerService", () => {
  it("creates a backend-confirmed partner invite and stores only a hash", async () => {
    const { owner, profiles, service } = createFixture();

    const invite = await service.createInvite(owner);
    const ownerProfile = profiles.get(owner.id);

    expect(invite.code).toMatch(/^SN-[A-Z0-9]{6,12}$/);
    expect(invite.inviteUrl).toContain(encodeURIComponent(invite.code));
    expect(ownerProfile.partnerSharing.invites).toHaveLength(1);
    expect(ownerProfile.partnerSharing.invites[0].codeHash).not.toBe(invite.code);
    expect(ownerProfile.partnerSharing.invites[0].permissions).toEqual([
      "pregnancy_timeline",
    ]);
  });

  it("can deliver the same partner invite by email without creating another sharing system", async () => {
    const { emailService, owner, profiles, service } = createFixture();

    const invite = await service.createInvite(owner, {
      partnerEmail: " Igor@Smart.Test ",
    });
    const ownerProfile = profiles.get(owner.id);

    expect(invite.email).toMatchObject({
      requested: true,
      delivered: true,
      target: "igor@smart.test",
      code: null,
    });
    expect(emailService.sendPartnerInviteEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "igor@smart.test",
        inviterName: owner.name,
        inviteUrl: invite.inviteUrl,
        code: invite.code,
        expiresAt: invite.expiresAt,
      })
    );
    expect(ownerProfile.partnerSharing.invites).toHaveLength(1);
    expect(ownerProfile.partnerSharing.links).toHaveLength(0);
    expect(ownerProfile.partnerSharing.invites[0].codeHash).not.toBe(invite.code);
  });

  it("accepts an invite, links both profiles, and returns only pregnancy timeline data", async () => {
    const { owner, partner, profiles, service } = createFixture();
    const invite = await service.createInvite(owner);

    const result = await service.acceptInvite(partner, invite.code);
    const ownerProfile = profiles.get(owner.id);
    const partnerProfile = profiles.get(partner.id);

    expect(result.ok).toBe(true);
    expect(ownerProfile.partnerSharing.links[0]).toMatchObject({
      partnerUserId: partner.id,
      role: "owner",
      permissions: ["pregnancy_timeline"],
      status: "active",
    });
    expect(partnerProfile.partnerSharing.links[0]).toMatchObject({
      partnerUserId: owner.id,
      role: "partner",
      permissions: ["pregnancy_timeline"],
      status: "active",
    });
    expect(result.share).toMatchObject({
      owner: { id: owner.id, name: owner.name },
      pregnancy: {
        mode: "pregnant",
        pregnancyWeek: 20,
        pregnancyDay: 3,
        dueDate: "2026-11-20",
      },
      timeline: {
        week: 20,
        completedWeeks: 20,
        days: 3,
        trimester: 2,
        month: 6,
      },
      baby: {
        sizeKey: "banana",
        lengthCm: 16.4,
        weightG: 331,
      },
    });
    expect(JSON.stringify(result.share)).not.toContain("Private clinician note");
    expect(JSON.stringify(result.share)).not.toContain("weightHistory");
    expect(JSON.stringify(result.share)).not.toContain("dailyCalories");
  });

  it("lists limited pregnancy shares for a linked partner", async () => {
    const { owner, partner, service } = createFixture();
    const invite = await service.createInvite(owner);
    await service.acceptInvite(partner, invite.code);

    const result = await service.listPregnancyShares(partner);

    expect(result.items).toHaveLength(1);
    expect(result.items[0].owner.name).toBe("Anna");
    expect(result.items[0].pregnancy.pregnancyWeek).toBe(20);
    expect(result.items[0].pregnancy.pregnancyDay).toBe(3);
  });

  it("recovers a partially saved connection when the same partner retries", async () => {
    const { owner, partner, profiles, service, stateRepository } = createFixture();
    const invite = await service.createInvite(owner);
    const save = stateRepository.upsertProfileState.getMockImplementation();
    stateRepository.upsertProfileState.mockImplementationOnce(save)
      .mockRejectedValueOnce(new Error("storage unavailable"));

    await expect(service.acceptInvite(partner, invite.code)).rejects.toThrow();
    const result = await service.acceptInvite(partner, invite.code);

    expect(result.ok).toBe(true);
    expect(profiles.get(owner.id).partnerSharing.links).toHaveLength(1);
    expect(profiles.get(partner.id).partnerSharing.links).toHaveLength(1);
    await expect(service.acceptInvite(partner, invite.code)).resolves.toMatchObject({ ok: true });
  });

  it("does not let another account claim a reserved invitation", async () => {
    const { owner, partner, service, stateRepository } = createFixture();
    const invite = await service.createInvite(owner);
    const save = stateRepository.upsertProfileState.getMockImplementation();
    stateRepository.upsertProfileState.mockImplementationOnce(save)
      .mockRejectedValueOnce(new Error("storage unavailable"));

    await expect(service.acceptInvite(partner, invite.code)).rejects.toThrow();
    await expect(service.acceptInvite(createUser("other", "Other"), invite.code))
      .rejects.toMatchObject({ code: "PARTNER_INVITE_NOT_FOUND" });
  });

  it("recovers an older consumed invite only for its recorded partner", async () => {
    const { owner, partner, profiles, service } = createFixture();
    const invite = await service.createInvite(owner);
    await service.acceptInvite(partner, invite.code);
    delete profiles.get(owner.id).partnerSharing.invites[0].acceptedByUserId;
    profiles.get(partner.id).partnerSharing.links = [];

    await expect(service.acceptInvite(partner, invite.code)).resolves.toMatchObject({ ok: true });
  });

  it("requires an active permission on both profiles before sharing data", async () => {
    const { owner, partner, profiles, service } = createFixture();
    const invite = await service.createInvite(owner);
    await service.acceptInvite(partner, invite.code);
    const ownerProfile = profiles.get(owner.id);
    ownerProfile.partnerSharing.links[0].status = "revoked";

    await expect(service.listPregnancyShares(partner)).resolves.toEqual({ items: [] });
    await expect(service.acceptInvite(partner, invite.code)).rejects.toMatchObject({
      code: "PARTNER_INVITE_NOT_FOUND",
    });
  });

  it.each(["owner", "partner"])("lets the %s disconnect both sides and invalidates the old invitation", async (role) => {
    const { owner, partner, profiles, service } = createFixture();
    const invite = await service.createInvite(owner);
    await service.acceptInvite(partner, invite.code);
    const currentUser = role === "owner" ? owner : partner;
    const targetUser = role === "owner" ? partner : owner;

    await expect(service.disconnectPartner(currentUser, targetUser.id)).resolves.toMatchObject({ ok: true });
    expect(profiles.get(owner.id).partnerSharing.links[0].status).toBe("revoked");
    expect(profiles.get(partner.id).partnerSharing.links[0].status).toBe("revoked");
    await expect(service.listPregnancyShares(partner)).resolves.toEqual({ items: [] });
    await expect(service.acceptInvite(partner, invite.code)).rejects.toMatchObject({ code: "PARTNER_INVITE_NOT_FOUND" });

    const newInvite = await service.createInvite(owner);
    await service.acceptInvite(partner, newInvite.code);
    expect(profiles.get(owner.id).partnerSharing.links).toHaveLength(1);
    expect(profiles.get(partner.id).partnerSharing.links).toHaveLength(1);
  });

  it("closes reads immediately and recovers disconnect after a second-write failure", async () => {
    const { owner, partner, service, stateRepository } = createFixture();
    const invite = await service.createInvite(owner);
    await service.acceptInvite(partner, invite.code);
    const save = stateRepository.upsertProfileState.getMockImplementation();
    stateRepository.upsertProfileState.mockImplementationOnce(save)
      .mockRejectedValueOnce(new Error("storage unavailable"));

    await expect(service.disconnectPartner(owner, partner.id)).rejects.toThrow();
    await expect(service.listPregnancyShares(partner)).resolves.toEqual({ items: [] });
    await expect(service.disconnectPartner(owner, partner.id)).resolves.toMatchObject({ ok: true });
  });

  it("rejects attempts to disconnect an unrelated account", async () => {
    const { owner, service } = createFixture();
    await expect(service.disconnectPartner(owner, "unrelated-user")).rejects.toMatchObject({
      code: "PARTNER_LINK_NOT_FOUND",
    });
  });

  it("does not confirm an invite when storage returns no saved profile", async () => {
    const { owner, service, stateRepository } = createFixture();
    stateRepository.upsertProfileState.mockResolvedValueOnce(null);

    await expect(service.createInvite(owner)).rejects.toMatchObject({
      code: "STATE_SYNC_UNAVAILABLE",
    });
  });

  it("keeps a manual invite available when email delivery throws", async () => {
    const { owner, service, emailService } = createFixture();
    emailService.sendPartnerInviteEmail.mockRejectedValueOnce(new Error("email unavailable"));

    await expect(service.createInvite(owner, { partnerEmail: "partner@smart.test" }))
      .resolves.toMatchObject({
        code: expect.stringMatching(/^SN-/),
        email: { requested: true, delivered: false },
      });
  });

  it("rebases sharing writes after a cloud version conflict without losing health data", async () => {
    const { owner, profiles, service, stateRepository } = createFixture();
    stateRepository.getSnapshotMetaByUserId = vi.fn()
      .mockResolvedValueOnce({ updatedAt: "version-1" })
      .mockResolvedValue({ updatedAt: "version-2" });
    stateRepository.upsertProfileState.mockImplementationOnce(async () => {
      profiles.set(owner.id, createProfile({ womenHealth: { mode: "pregnant", notes: "New doctor note" } }));
      throw Object.assign(new Error("conflict"), { code: "STATE_CONFLICT" });
    });

    await service.createInvite(owner);

    expect(profiles.get(owner.id).womenHealth.notes).toBe("New doctor note");
    expect(stateRepository.upsertProfileState).toHaveBeenLastCalledWith(
      owner.id, expect.any(Object), { baseVersion: "version-2" }
    );
  });

  it("restores partner access from real storage after reopening and respects revocation", async () => {
    const directory = await mkdtemp(join(tmpdir(), "smart-nutrition-partner-"));
    const storageOptions = {
      dataDir: directory, sqlitePath: join(directory, "test.sqlite"),
      legacyJsonPath: join(directory, "legacy.json"), backupDir: join(directory, "backups"),
      backupIntervalMs: 60_000, maxBackupFilesPerUser: 5,
    };
    let storage;
    try {
      storage = await createSqliteStorage(storageOptions);
      const owner = { ...createUser("owner-storage", "Anna"), age: 30, weight: 67, height: 168,
        gender: "female", goal: "maintain", activity: "moderate", createdAt: new Date().toISOString(),
        passwordHash: "test-hash", passwordSalt: "test-salt", passwordVersion: 1 };
      const partner = { ...owner, ...createUser("partner-storage", "Igor"), gender: "male" };
      for (const user of [owner, partner]) {
        storage.insertUser(user);
        storage.upsertProfileState(user.id, {
          ...createInitialProfileState(user),
          womenHealth: user.id === owner.id ? createProfile().womenHealth : { mode: "none" },
        });
      }
      const buildService = () => createPartnerService({
        authRepository: storage, stateRepository: storage,
        config: { jwtSecret: "x".repeat(48), appBaseUrl: "https://smart.test" },
      });
      const invite = await buildService().createInvite(owner);
      const connected = await buildService().acceptInvite(partner, invite.code);
      expect(connected.profile.partnerSharing.links[0].role).toBe("partner");
      expect(connected.meta.updatedAt).toBeTruthy();
      storage.close();
      const legacyDatabase = new DatabaseSync(storageOptions.sqlitePath);
      legacyDatabase.exec("ALTER TABLE profile_states DROP COLUMN context_json");
      legacyDatabase.close();
      storage = await createSqliteStorage(storageOptions);
      expect(storage.getProfileStateByUserId(owner.id, owner).womenHealth).toMatchObject({
        mode: "pregnant", pregnancyWeek: 20, notes: "Private clinician note",
      });
      await expect(buildService().listPregnancyShares(partner)).resolves.toMatchObject({
        items: [{ owner: { id: owner.id } }],
      });
      await expect(buildService().acceptInvite(partner, invite.code)).resolves.toMatchObject({ ok: true });
      const savedOwner = storage.getProfileStateByUserId(owner.id, owner);
      expect(savedOwner.partnerSharing.invites[0].acceptedByUserId).toBe(partner.id);
      savedOwner.partnerSharing.links[0].status = "revoked";
      storage.upsertProfileState(owner.id, savedOwner);
      await expect(buildService().listPregnancyShares(partner)).resolves.toEqual({ items: [] });
      storage.close();
      storage = await createSqliteStorage(storageOptions);
      await expect(buildService().listPregnancyShares(partner)).resolves.toEqual({ items: [] });
    } finally {
      storage?.close();
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("derives partner pregnancy timeline from due date when week is missing", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-12T12:00:00.000Z"));

    try {
      const { owner, partner, profiles, service } = createFixture();
      profiles.set(
        owner.id,
        createProfile({
          womenHealth: {
            mode: "pregnant",
            pregnancyWeek: null,
            pregnancyDay: null,
            dueDate: "2026-11-20T00:00:00.000Z",
            lastPeriodStartDate: null,
            doctorConfirmed: true,
            notes: "Private clinician note",
            updatedAt: "2026-07-10T12:00:00.000Z",
          },
        })
      );
      const invite = await service.createInvite(owner);

      const result = await service.acceptInvite(partner, invite.code);

      expect(result.share.pregnancy.pregnancyWeek).toBe(21);
      expect(result.share.timeline).toMatchObject({
        week: 21,
        completedWeeks: 21,
        days: 2,
        trimester: 2,
        month: 6,
      });
      expect(result.share.baby.sizeKey).toBe("carrot");
      expect(JSON.stringify(result.share)).not.toContain("Private clinician note");
    } finally {
      vi.useRealTimers();
    }
  });
});
