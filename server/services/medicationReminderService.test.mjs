import { describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSqliteStorage } from "../storage/sqlite.mjs";
import { createAuthRepository } from "../repositories/authRepository.mjs";
import {
  calculateNextMedicationRunAt,
  createMedicationReminderService,
  parseMedicationReminderText,
  parseTaskReminderText,
} from "./medicationReminderService.mjs";

const createUser = (overrides = {}) => ({
  id: "user-1",
  name: "Test User",
  telegramChatId: "123",
  medicationReminders: [],
  ...overrides,
});

describe("medicationReminderService", () => {
  it.each([null, { id: "user-1", medicationReminders: [] }])(
    "does not confirm a reminder without persisted data: %j", async (saved) => {
      const service = createMedicationReminderService({
        authRepository: { updateUserReminders: vi.fn(async () => saved) },
      });
      await expect(service.createTaskReminderFromText(
        createUser(), "Call doctor at 10:00", new Date("2026-06-20T05:00:00.000Z")
      )).rejects.toMatchObject({ code: "STATE_SYNC_UNAVAILABLE" });
    }
  );

  it("merges stale independent reminder actions and retains all sent receipts in real storage", async () => {
    const directory = await mkdtemp(join(tmpdir(), "smart-nutrition-reminders-"));
    let storage;
    try {
      storage = await createSqliteStorage({
        dataDir: directory, sqlitePath: join(directory, "test.sqlite"),
        legacyJsonPath: join(directory, "legacy.json"), backupDir: join(directory, "backups"),
        backupIntervalMs: 60_000, maxBackupFilesPerUser: 5,
      });
      const user = { ...createUser(), email: "reminder-qa@example.com", age: 30,
        weight: 70, height: 175, gender: "male", goal: "maintain", activity: "moderate",
        role: "USER", passwordHash: "test-hash", passwordSalt: "test-salt", passwordVersion: 1,
        createdAt: "2026-06-20T05:00:00.000Z" };
      storage.insertUser(user);
      const service = createMedicationReminderService({ authRepository: createAuthRepository(storage) });
      const now = new Date("2026-06-20T05:00:00.000Z");
      await service.createTaskReminderFromText(user, "Call doctor at 10:00", now);
      await service.createTaskReminderFromText(user, "Buy groceries at 10:00", now);
      const before = storage.findUserById(user.id);
      expect(before.medicationReminders).toHaveLength(2);
      expect(() => storage.updateUserReminders(user.id, [], { expectedReminders: [] }))
        .toThrow(expect.objectContaining({ code: "STATE_CONFLICT" }));
      const sendReminder = vi.fn(async () => {});
      const dueAt = new Date(before.medicationReminders[0].nextRunAt);
      await service.sendDueReminders({ users: [before], sendReminder, now: dueAt });
      const after = storage.findUserById(user.id);
      expect(sendReminder).toHaveBeenCalledTimes(2);
      expect(after.medicationReminders.every((item) => !item.active && !item.nextRunAt)).toBe(true);
      expect(after.medicationReminders.every((item) => item.events.filter((event) => event.action === "sent").length === 1)).toBe(true);
      await service.sendDueReminders({ users: [after], sendReminder, now: dueAt });
      expect(sendReminder).toHaveBeenCalledTimes(2);
      await expect(service.pauseReminder(before, before.medicationReminders[0].id, dueAt))
        .rejects.toMatchObject({ code: "STATE_CONFLICT" });
    } finally {
      storage?.close();
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("parses explicit medication times, dose and duration from natural text", () => {
    const reminder = parseMedicationReminderText(
      "Амоксиклав 875 мг, 2 раза в день, 08:00 и 20:00, 7 дней",
      { now: new Date("2026-06-20T05:00:00.000Z") }
    );

    expect(reminder).toMatchObject({
      title: "Амоксиклав",
      dose: "875 мг",
      times: ["08:00", "20:00"],
      durationDays: 7,
      active: true,
    });
    expect(reminder.nextRunAt).toBeTruthy();
  });

  it("parses plain reminder language with morning phrase", () => {
    const reminder = parseMedicationReminderText(
      "Напоминай пить витамин D по 1 капсуле каждый день в 9 утра",
      { now: new Date("2026-06-20T05:00:00.000Z") }
    );

    expect(reminder).toMatchObject({
      title: "витамин D",
      dose: "1 капсуле",
      times: ["09:00"],
    });
  });

  it("parses Ukrainian daily wording used in Telegram smoke tests", () => {
    const reminder = parseMedicationReminderText("Вітамін D 1 капсула щодня о 09:00", {
      now: new Date("2026-06-20T05:00:00.000Z"),
    });

    expect(reminder).toMatchObject({
      title: "Вітамін D",
      dose: "1 капсула",
      times: ["09:00"],
    });
  });

  it("cleans natural Telegram medication wording into a useful title", () => {
    expect(
      parseMedicationReminderText("Мне надо пить витамины в 10:00", {
        now: new Date("2026-06-20T05:00:00.000Z"),
      })
    ).toMatchObject({
      title: "витамины",
      times: ["10:00"],
    });
    expect(
      parseMedicationReminderText("И в 22:00 выпить магний", {
        now: new Date("2026-06-20T05:00:00.000Z"),
      })
    ).toMatchObject({
      title: "магний",
      times: ["22:00"],
    });
  });

  it("does not create a reminder without a usable schedule", () => {
    expect(parseMedicationReminderText("Магний")).toBeNull();
  });

  it("parses medication reminders that should fire after a real lunch", () => {
    const reminder = parseMedicationReminderText("Магний 1 капсула после обеда", {
      now: new Date("2026-06-20T05:00:00.000Z"),
    });

    expect(reminder).toMatchObject({
      title: "Магний",
      dose: "1 капсула",
      times: [],
      trigger: {
        kind: "after_meal",
        mealType: "lunch",
        offsetMinutes: 0,
        windowStart: "12:00",
        windowEnd: "16:30",
      },
      nextRunAt: null,
      active: true,
    });
  });

  it("parses ordinary task reminders without treating them as medication", () => {
    const reminder = parseTaskReminderText("Напомни позвонить врачу о 10:00", {
      now: new Date("2026-06-20T05:00:00.000Z"),
    });

    expect(reminder).toMatchObject({
      type: "task",
      title: "позвонить врачу",
      times: ["10:00"],
      repeat: "once",
      durationDays: 1,
    });
    expect(reminder.dose).toBe("");
    expect(reminder.nextRunAt).toBeTruthy();
  });

  it("removes dangling conjunctions after multiple times in family task reminders", () => {
    const reminder = parseTaskReminderText("Напомни маме измерить давление в 8:00 и 20:00", {
      now: new Date("2026-06-20T05:00:00.000Z"),
    });

    expect(reminder).toMatchObject({
      type: "task",
      title: "маме измерить давление",
      times: ["08:00", "20:00"],
    });
  });

  it("parses tomorrow evening pressure reminders as a real one-time task", () => {
    const reminder = parseTaskReminderText("Напомни завтра вечером померять давление", {
      now: new Date("2026-06-20T05:00:00.000Z"),
    });

    expect(reminder).toMatchObject({
      type: "task",
      title: "померять давление",
      times: ["21:00"],
      repeat: "once",
      durationDays: 1,
      nextRunAt: "2026-06-21T19:00:00.000Z",
    });
  });

  it("parses long horizon birthday reminders without losing backend confirmation", () => {
    const reminder = parseTaskReminderText("Напомни через год день рождения мамы", {
      now: new Date("2026-06-20T05:00:00.000Z"),
    });

    expect(reminder).toMatchObject({
      type: "task",
      title: "день рождения мамы",
      times: ["09:00"],
      repeat: "once",
      durationDays: 365,
      nextRunAt: "2027-06-20T07:00:00.000Z",
    });
  });

  it("calculates next run from local reminder times", () => {
    const nextRunAt = calculateNextMedicationRunAt(
      {
        times: ["08:00", "20:00"],
        timezone: "Europe/Warsaw",
      },
      { from: new Date("2026-06-20T07:00:00.000Z") }
    );

    expect(nextRunAt).toBe("2026-06-20T18:00:00.000Z");
  });

  it("stops course reminders after their fixed duration window", () => {
    const reminder = {
      times: ["08:00"],
      timezone: "Europe/Warsaw",
      durationDays: 1,
      createdAt: "2026-06-20T05:00:00.000Z",
      endsAt: "2026-06-21T05:00:00.000Z",
    };

    expect(
      calculateNextMedicationRunAt(reminder, {
        from: new Date("2026-06-20T05:30:00.000Z"),
      })
    ).toBe("2026-06-20T06:00:00.000Z");
    expect(
      calculateNextMedicationRunAt(reminder, {
        from: new Date("2026-06-20T06:01:00.000Z"),
      })
    ).toBeNull();
  });

  it("creates reminders and persists them on the user record", async () => {
    const repository = {
      updateUserMedicationReminders: vi.fn(async (userId, reminders) => ({
        ...createUser({ id: userId }),
        medicationReminders: reminders,
      })),
    };
    const service = createMedicationReminderService({ authRepository: repository });
    const result = await service.createReminderFromText(
      createUser(),
      "Магний 1 капсула в 21:00",
      new Date("2026-06-20T10:00:00.000Z")
    );

    expect(result.ok).toBe(true);
    expect(result.reminder.title).toBe("Магний");
    expect(repository.updateUserMedicationReminders).toHaveBeenCalledWith(
      "user-1",
      expect.arrayContaining([expect.objectContaining({ title: "Магний" })])
    );
  });

  it("creates task reminders and persists them with medication reminders", async () => {
    const repository = {
      updateUserMedicationReminders: vi.fn(async (userId, reminders) => ({
        ...createUser({ id: userId }),
        medicationReminders: reminders,
      })),
    };
    const service = createMedicationReminderService({ authRepository: repository });
    const result = await service.createTaskReminderFromText(
      createUser(),
      "Напомни позвонить врачу о 10:00",
      new Date("2026-06-20T05:00:00.000Z")
    );

    expect(result.ok).toBe(true);
    expect(result.reminder).toMatchObject({
      type: "task",
      title: "позвонить врачу",
      repeat: "once",
    });
    expect(repository.updateUserMedicationReminders).toHaveBeenCalledWith(
      "user-1",
      expect.arrayContaining([expect.objectContaining({ type: "task" })])
    );
  });

  it("marks one-time task reminders inactive after the first successful send", async () => {
    const initialReminder = parseTaskReminderText("Напомни позвонить врачу о 10:00", {
      now: new Date("2026-06-20T05:00:00.000Z"),
    });
    const user = createUser({ medicationReminders: [initialReminder] });
    const repository = {
      updateUserMedicationReminders: vi.fn(async (userId, reminders) => ({
        ...user,
        id: userId,
        medicationReminders: reminders,
      })),
    };
    const service = createMedicationReminderService({ authRepository: repository });
    const sendReminder = vi.fn(async () => {});

    await service.sendDueReminders({
      users: [user],
      sendReminder,
      now: new Date(initialReminder.nextRunAt),
    });

    const persistedReminder = repository.updateUserMedicationReminders.mock.calls[0][1][0];
    expect(persistedReminder.active).toBe(false);
    expect(persistedReminder.nextRunAt).toBeNull();
  });

  it("sends after-lunch medication reminders only after a real lunch entry", async () => {
    const initialReminder = parseMedicationReminderText("Магний 1 капсула после обеда", {
      now: new Date("2026-06-20T05:00:00.000Z"),
    });
    const user = createUser({ medicationReminders: [initialReminder] });
    let persistedReminders = [initialReminder];
    const repository = {
      updateUserMedicationReminders: vi.fn(async (userId, reminders) => {
        persistedReminders = reminders;
        return {
          ...user,
          id: userId,
          medicationReminders: reminders,
        };
      }),
    };
    const service = createMedicationReminderService({ authRepository: repository });
    const sendReminder = vi.fn(async () => {});
    const getMealState = vi.fn(async () => ({
      items: [
        {
          id: "meal-lunch-1",
          mealType: "lunch",
          eatenAt: "2026-06-20T12:30:00.000Z",
        },
      ],
    }));

    await service.sendDueReminders({
      users: [user],
      sendReminder,
      getMealState,
      now: new Date("2026-06-20T10:00:00.000Z"),
    });
    expect(sendReminder).not.toHaveBeenCalled();

    await service.sendDueReminders({
      users: [user],
      sendReminder,
      getMealState,
      now: new Date("2026-06-20T12:31:00.000Z"),
    });
    expect(sendReminder).toHaveBeenCalledTimes(1);
    expect(repository.updateUserMedicationReminders.mock.calls[0][1][0]).toMatchObject({
      active: true,
      nextRunAt: null,
      events: expect.arrayContaining([
        expect.objectContaining({
          action: "sent",
          scheduledFor: "after_meal:lunch:2026-06-20",
        }),
      ]),
    });

    await service.sendDueReminders({
      users: [{ ...user, medicationReminders: persistedReminders }],
      sendReminder,
      getMealState,
      now: new Date("2026-06-20T15:00:00.000Z"),
    });
    expect(sendReminder).toHaveBeenCalledTimes(1);
  });

  it("reactivates a sent one-time task reminder when it is snoozed", async () => {
    const sentReminder = {
      ...parseTaskReminderText("Напомни позвонить врачу о 10:00", {
        now: new Date("2026-06-20T05:00:00.000Z"),
      }),
      active: false,
      nextRunAt: null,
      lastSentAt: "2026-06-20T08:00:00.000Z",
    };
    const user = createUser({ medicationReminders: [sentReminder] });
    const repository = {
      updateUserMedicationReminders: vi.fn(async (userId, reminders) => ({
        ...user,
        id: userId,
        medicationReminders: reminders,
      })),
    };
    const service = createMedicationReminderService({ authRepository: repository });
    const result = await service.recordReminderAction(
      user,
      sentReminder.id,
      "snoozed",
      new Date("2026-06-20T08:01:00.000Z")
    );

    expect(result.ok).toBe(true);
    expect(result.reminder).toMatchObject({
      active: true,
      nextRunAt: "2026-06-20T08:11:00.000Z",
    });
    expect(repository.updateUserMedicationReminders.mock.calls[0][1][0]).toMatchObject({
      active: true,
      nextRunAt: "2026-06-20T08:11:00.000Z",
    });
  });

  it("records dose actions without duplicating reminders", async () => {
    const initialReminder = parseMedicationReminderText("Магний 1 капсула в 21:00", {
      now: new Date("2026-06-20T10:00:00.000Z"),
    });
    const user = createUser({ medicationReminders: [initialReminder] });
    const repository = {
      updateUserMedicationReminders: vi.fn(async (userId, reminders) => ({
        ...user,
        id: userId,
        medicationReminders: reminders,
      })),
    };
    const service = createMedicationReminderService({ authRepository: repository });
    const result = await service.recordDoseAction(
      user,
      initialReminder.id,
      "taken",
      new Date("2026-06-20T19:05:00.000Z")
    );

    expect(result.ok).toBe(true);
    expect(result.reminder.events).toHaveLength(1);
    expect(result.reminder.events[0]).toMatchObject({ action: "taken" });
    expect(repository.updateUserMedicationReminders.mock.calls[0][1]).toHaveLength(1);
  });

  it("advances daily reminders after a manual completed action", async () => {
    const initialReminder = parseMedicationReminderText("Магний 1 капсула в 21:00", {
      now: new Date("2026-06-20T10:00:00.000Z"),
    });
    const user = createUser({ medicationReminders: [initialReminder] });
    const repository = {
      updateUserMedicationReminders: vi.fn(async (userId, reminders) => ({
        ...user,
        id: userId,
        medicationReminders: reminders,
      })),
    };
    const service = createMedicationReminderService({ authRepository: repository });
    const result = await service.recordDoseAction(
      user,
      initialReminder.id,
      "taken",
      new Date("2026-06-20T19:05:00.000Z")
    );

    expect(result.ok).toBe(true);
    expect(result.reminder).toMatchObject({
      active: true,
      nextRunAt: "2026-06-21T19:00:00.000Z",
    });
    expect(repository.updateUserMedicationReminders.mock.calls[0][1][0]).toMatchObject({
      active: true,
      nextRunAt: "2026-06-21T19:00:00.000Z",
    });
  });

  it("keeps the already advanced schedule when a sent Telegram reminder is marked completed", async () => {
    const sentReminder = {
      ...parseMedicationReminderText("Магний 1 капсула в 21:00", {
        now: new Date("2026-06-19T10:00:00.000Z"),
      }),
      lastSentAt: "2026-06-20T19:00:00.000Z",
      nextRunAt: "2026-06-21T19:00:00.000Z",
    };
    const user = createUser({ medicationReminders: [sentReminder] });
    const repository = {
      updateUserMedicationReminders: vi.fn(async (userId, reminders) => ({
        ...user,
        id: userId,
        medicationReminders: reminders,
      })),
    };
    const service = createMedicationReminderService({ authRepository: repository });
    const result = await service.recordDoseAction(
      user,
      sentReminder.id,
      "taken",
      new Date("2026-06-20T19:05:00.000Z")
    );

    expect(result.ok).toBe(true);
    expect(result.reminder).toMatchObject({
      active: true,
      nextRunAt: "2026-06-21T19:00:00.000Z",
    });
  });

  it("deactivates one-time task reminders after they are marked done", async () => {
    const initialReminder = parseTaskReminderText("Напомни позвонить врачу о 10:00", {
      now: new Date("2026-06-20T05:00:00.000Z"),
    });
    const user = createUser({ medicationReminders: [initialReminder] });
    const repository = {
      updateUserMedicationReminders: vi.fn(async (userId, reminders) => ({
        ...user,
        id: userId,
        medicationReminders: reminders,
      })),
    };
    const service = createMedicationReminderService({ authRepository: repository });
    const result = await service.recordDoseAction(
      user,
      initialReminder.id,
      "done",
      new Date("2026-06-20T08:05:00.000Z")
    );

    expect(result.ok).toBe(true);
    expect(result.reminder).toMatchObject({
      active: false,
      nextRunAt: null,
    });
    expect(repository.updateUserMedicationReminders.mock.calls[0][1][0]).toMatchObject({
      active: false,
      nextRunAt: null,
    });
  });

  it("updates the latest reminder schedule from a short correction message", async () => {
    const firstReminder = parseMedicationReminderText("Магний 1 капсула в 22:00", {
      now: new Date("2026-06-20T10:00:00.000Z"),
    });
    const user = createUser({ medicationReminders: [firstReminder] });
    const repository = {
      updateUserMedicationReminders: vi.fn(async (userId, reminders) => ({
        ...user,
        id: userId,
        medicationReminders: reminders,
      })),
    };
    const service = createMedicationReminderService({ authRepository: repository });
    const result = await service.updateLatestReminderSchedule(
      user,
      "Ой в 23",
      new Date("2026-06-20T19:05:00.000Z")
    );

    expect(result).toMatchObject({
      ok: true,
      reminder: {
        title: "Магний",
        times: ["23:00"],
      },
    });
    expect(result.reminder.events.at(-1)).toMatchObject({ action: "schedule_updated" });
  });

  it("pauses and resumes reminders with recalculated next run", async () => {
    const initialReminder = parseMedicationReminderText("Магний 1 капсула в 21:00", {
      now: new Date("2026-06-20T10:00:00.000Z"),
    });
    const user = createUser({ medicationReminders: [initialReminder] });
    const repository = {
      updateUserMedicationReminders: vi.fn(async (userId, reminders) => ({
        ...user,
        id: userId,
        medicationReminders: reminders,
      })),
    };
    const service = createMedicationReminderService({ authRepository: repository });

    const paused = await service.pauseReminder(
      user,
      initialReminder.id,
      new Date("2026-06-20T12:00:00.000Z")
    );
    const resumed = await service.resumeReminder(
      { ...user, medicationReminders: [paused.reminder] },
      initialReminder.id,
      new Date("2026-06-20T12:05:00.000Z")
    );

    expect(paused.reminder).toMatchObject({
      active: false,
      nextRunAt: null,
    });
    expect(paused.reminder.events.at(-1)).toMatchObject({ action: "paused" });
    expect(resumed.reminder).toMatchObject({
      active: true,
      nextRunAt: "2026-06-20T19:00:00.000Z",
    });
    expect(resumed.reminder.events.at(-1)).toMatchObject({ action: "resumed" });
  });

  it("deletes reminders from persistent storage", async () => {
    const initialReminder = parseTaskReminderText("Напомни позвонить врачу о 10:00", {
      now: new Date("2026-06-20T05:00:00.000Z"),
    });
    const user = createUser({ medicationReminders: [initialReminder] });
    const repository = {
      updateUserMedicationReminders: vi.fn(async (userId, reminders) => ({
        ...user,
        id: userId,
        medicationReminders: reminders,
      })),
    };
    const service = createMedicationReminderService({ authRepository: repository });
    const result = await service.deleteReminder(user, initialReminder.id);

    expect(result.ok).toBe(true);
    expect(repository.updateUserMedicationReminders).toHaveBeenCalledWith("user-1", []);
  });

  it("snoozes reminders for an explicit number of minutes", async () => {
    const initialReminder = parseTaskReminderText("Напомни позвонить врачу о 10:00", {
      now: new Date("2026-06-20T05:00:00.000Z"),
    });
    const user = createUser({ medicationReminders: [initialReminder] });
    const repository = {
      updateUserMedicationReminders: vi.fn(async (userId, reminders) => ({
        ...user,
        id: userId,
        medicationReminders: reminders,
      })),
    };
    const service = createMedicationReminderService({ authRepository: repository });
    const result = await service.snoozeReminder(
      user,
      initialReminder.id,
      15,
      new Date("2026-06-20T08:00:00.000Z")
    );

    expect(result.ok).toBe(true);
    expect(result.reminder).toMatchObject({
      active: true,
      nextRunAt: "2026-06-20T08:15:00.000Z",
    });
  });

  it("sends due reminders and advances the next run only after a successful send", async () => {
    const initialReminder = {
      ...parseMedicationReminderText("Магний 1 капсула в 21:00", {
        now: new Date("2026-06-19T10:00:00.000Z"),
      }),
      nextRunAt: "2026-06-20T19:00:00.000Z",
    };
    const user = createUser({ medicationReminders: [initialReminder] });
    const repository = {
      updateUserMedicationReminders: vi.fn(async (userId, reminders) => ({
        ...user,
        id: userId,
        medicationReminders: reminders,
      })),
    };
    const service = createMedicationReminderService({ authRepository: repository });
    const sendReminder = vi.fn(async () => {});

    await service.sendDueReminders({
      users: [user],
      sendReminder,
      now: new Date("2026-06-20T19:01:00.000Z"),
    });

    expect(sendReminder).toHaveBeenCalledWith(
      user,
      expect.objectContaining({ id: initialReminder.id })
    );
    const persistedReminder = repository.updateUserMedicationReminders.mock.calls[0][1][0];
    expect(persistedReminder.lastSentAt).toBe("2026-06-20T19:01:00.000Z");
    expect(persistedReminder.nextRunAt).toBe("2026-06-21T19:00:00.000Z");
  });
});
