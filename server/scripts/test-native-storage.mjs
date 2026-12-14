import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Pool } from "pg";
import { MongoClient } from "mongodb";
import { createStorage } from "../storage/index.mjs";
import { createAssistantMemoryRepository } from "../repositories/assistantMemoryRepository.mjs";
import { createCommunityService } from "../services/communityService.mjs";
import { createPlatformService } from "../services/platformService.mjs";
import { createPlatformRepository } from "../repositories/platformRepository.mjs";
import { createInitialProfileState } from "../lib/domain.mjs";
import { createStateService } from "../services/stateService.mjs";
import { createStateRepository } from "../repositories/stateRepository.mjs";
import { requireMealEntryCommand, requireMealIntakeCommand } from "../lib/mealEntryDrafts.mjs";
import { createSupportService } from "../services/supportService.mjs";
import { companionCatalog } from "../services/companionProgressPolicy.mjs";

const fail = (code) => { const error = new Error(code); error.code = code; throw error; };
const GUARD = "smart-nutrition-native-qa-v1";

export const readNativeQaConfig = (env = process.env) => {
  const provider = env.SN_NATIVE_QA_PROVIDER;
  const name = env.SN_NATIVE_QA_DATABASE;
  if (!["postgres", "mongodb"].includes(provider)) fail("QA_PROVIDER_REQUIRED");
  if (!/^smart_nutrition_qa_[a-z0-9_]{8,48}$/.test(name ?? "")) fail("QA_DATABASE_NAME_REQUIRED");
  if (env.SN_NATIVE_QA_CONFIRM_DATABASE !== name) fail("QA_DATABASE_CONFIRMATION_REQUIRED");
  const uri = provider === "postgres" ? env.SN_NATIVE_QA_POSTGRES_URL : env.SN_NATIVE_QA_MONGO_URI;
  if (!uri) fail("QA_CONNECTION_REQUIRED");
  if ([env.SMART_NUTRITION_DATABASE_URL, env.DATABASE_URL, env.POSTGRES_URL,
    env.SMART_NUTRITION_MONGO_URI, env.SMART_NUTRITION_MONGODB_URI, env.MONGODB_URI].includes(uri)) fail("PRODUCTION_CONNECTION_REFUSED");
  try {
    if (provider === "postgres") {
      const url = new URL(uri);
      if (!["postgres:", "postgresql:"].includes(url.protocol) || decodeURIComponent(url.pathname.slice(1)) !== name ||
        [...url.searchParams.keys()].some((key) => !["sslmode", "application_name"].includes(key))) fail("QA_CONNECTION_TARGET_MISMATCH");
    } else {
      const queryStart = uri.indexOf("?");
      const query = new URLSearchParams(queryStart >= 0 ? uri.slice(queryStart + 1) : "");
      if ([...query.keys()].some((key) => key.toLowerCase() === "dbname")) fail("QA_CONNECTION_TARGET_MISMATCH");
      const client = new MongoClient(uri);
      if (client.options.dbName !== name || client.options.readPreference.mode !== "primary") fail("QA_CONNECTION_TARGET_MISMATCH");
    }
  } catch (error) {
    if (error.code === "QA_CONNECTION_TARGET_MISMATCH") throw error;
    fail("QA_CONNECTION_INVALID");
  }
  return { provider, name, uri };
};

const preflight = async ({ provider, name, uri }) => {
  if (provider === "postgres") {
    const pool = new Pool({ connectionString: uri, connectionTimeoutMillis: 10_000 });
    let client;
    try {
      client = await pool.connect();
      const actual = (await client.query("SELECT current_database() AS name, current_schema() AS schema")).rows[0];
      if (actual?.name !== name || actual.schema !== "public") fail("QA_CONNECTED_DATABASE_MISMATCH");
      await client.query("SELECT pg_advisory_lock(1936614254, 7162)");
      try {
        const tables = (await client.query(`SELECT schemaname, tablename FROM pg_catalog.pg_tables
          WHERE schemaname NOT IN ('pg_catalog', 'information_schema') AND schemaname NOT LIKE 'pg_toast%'`)).rows;
        if (tables.some((row) => row.schemaname !== "public")) fail("NON_QA_DATABASE_REFUSED");
        if (tables.length) {
          if (!tables.some((row) => row.tablename === "sn_native_qa_guard")) fail("NON_QA_DATABASE_REFUSED");
          if ((await client.query("SELECT marker FROM sn_native_qa_guard WHERE id = 1")).rows[0]?.marker !== GUARD) fail("NON_QA_DATABASE_REFUSED");
        } else {
          await client.query("CREATE TABLE sn_native_qa_guard (id INTEGER PRIMARY KEY, marker TEXT NOT NULL)");
          await client.query("INSERT INTO sn_native_qa_guard (id, marker) VALUES (1, $1)", [GUARD]);
        }
      } finally { await client.query("SELECT pg_advisory_unlock(1936614254, 7162)"); }
    } finally { client?.release(); await pool.end(); }
  } else {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10_000 });
    try {
      await client.connect();
      const database = client.db(name), hello = await database.command({ hello: 1 });
      if (!hello.setName && hello.msg !== "isdbgrid") fail("MONGO_REPLICA_SET_REQUIRED");
      const collections = await database.listCollections({}, { nameOnly: true }).toArray();
      if (collections.length && (await database.collection("sn_native_qa_guard").findOne({ _id: GUARD }))?.marker !== GUARD) fail("NON_QA_DATABASE_REFUSED");
      await database.collection("sn_native_qa_guard").updateOne({ _id: GUARD }, { $setOnInsert: { marker: GUARD } }, { upsert: true });
    } finally { await client.close(); }
  }
};

const runNativeStorageAcceptance = async (target) => {
  target = readNativeQaConfig({ ...process.env, SN_NATIVE_QA_PROVIDER: target?.provider,
    SN_NATIVE_QA_DATABASE: target?.name, SN_NATIVE_QA_CONFIRM_DATABASE: target?.name,
    SN_NATIVE_QA_POSTGRES_URL: target?.provider === "postgres" ? target.uri : undefined,
    SN_NATIVE_QA_MONGO_URI: target?.provider === "mongodb" ? target.uri : undefined });
  let step = "preflight", first, second, directory, result, failure;
  const users = ["a", "b", "moderator"].map((name) => ({ id: `nativeqa_${randomUUID()}`, name: `Native QA ${name}`,
    email: `nativeqa-${randomUUID()}@example.test`, role: name === "moderator" ? "MODERATOR" : "USER",
    age: 30, height: 175, weight: 70, gender: "male", activity: "moderate", goal: "maintain",
    passwordHash: "synthetic-unusable-hash", passwordSalt: "synthetic-unused-salt", passwordVersion: "pbkdf2-sha256",
    emailVerified: true, createdAt: new Date().toISOString() }));
  const [a, b, moderator] = users;
  const quiet = { info() {}, warn() {} };
  try {
    await preflight(target);
    directory = await mkdtemp(join(tmpdir(), "smart-nutrition-native-qa-"));
    const config = { databaseProvider: target.provider, postgresUrl: target.provider === "postgres" ? target.uri : undefined,
      mongoUri: target.provider === "mongodb" ? target.uri : undefined, mongoDatabaseName: target.name,
      mongoConnectRetries: 1, logger: quiet, communityV2Enabled: true, dataDir: directory,
      backupDir: join(directory, "backups"), backupIntervalMs: 3_600_000, maxBackupFilesPerUser: 2 };
    step = "migration-and-independent-connections";
    const connections = await Promise.allSettled([createStorage(config), createStorage(config)]);
    first = connections[0].status === "fulfilled" ? connections[0].value : undefined;
    second = connections[1].status === "fulfilled" ? connections[1].value : undefined;
    const failedConnection = connections.find((connection) => connection.status === "rejected");
    if (failedConnection) throw failedConnection.reason;
    step = "admin-photo-statistics-unavailable";
    assert.equal((await first.getAdminStats()).photoAnalysesTotal, null);
    assert.equal((await second.getAdminStats()).photoAnalysesTotal, null);
    for (const user of users) {
      await first.insertUser(user);
      await first.upsertSnapshot(user.id, { profile: createInitialProfileState(user) });
    }
    step = "onboarding-draft-owner-and-restore";
    const draftUser = { ...b, id: `nativeqa_${randomUUID()}`, email: `nativeqa-${randomUUID()}@example.test` };
    users.push(draftUser);
    await first.insertUser(draftUser);
    await first.upsertSnapshot(draftUser.id, { profile: createInitialProfileState(draftUser) });
    const draftService = createStateService({ stateRepository: createStateRepository(first) });
    const draftBase = await first.getProfileStateByUserId(draftUser.id, draftUser);
    const privateDraft = { ownerUserId: draftUser.id, step: "women-health", updatedAt: new Date().toISOString(), answers: { name: "Private unfinished name", gender: "female", womenHealthMode: "pregnant", pregnancyWeek: 12, pregnancyDay: 3, personality: "scientific", supportNote: "Synthetic draft only" } };
    await draftService.saveProfileState(draftUser, { ...draftBase, onboardingDraft: privateDraft });
    const restoredDraft = await second.getProfileStateByUserId(draftUser.id, draftUser);
    assert.deepEqual(restoredDraft.onboardingDraft.answers, privateDraft.answers);
    assert.equal(restoredDraft.assistant.onboarding.completedAt, null);
    await assert.rejects(draftService.saveProfileState(draftUser, { ...draftBase, onboardingDraft: { ...privateDraft, ownerUserId: a.id } }), { code: "INVALID_PROFILE_STATE" });
    const staleDraftVersion = (await second.getSnapshotMetaByUserId(draftUser.id)).updatedAt;
    await draftService.saveProfileState(draftUser, { ...restoredDraft, onboardingDraft: { ...privateDraft, answers: { ...privateDraft.answers, name: "Latest unfinished name" } } }, { baseVersion: staleDraftVersion });
    await assert.rejects(second.upsertProfileState(draftUser.id, restoredDraft, { baseVersion: staleDraftVersion }), { code: "STATE_CONFLICT" });
    const completedDraft = { ...restoredDraft, onboardingDraft: null, assistant: { ...restoredDraft.assistant, onboarding: { ...restoredDraft.assistant.onboarding, completedAt: new Date().toISOString() } } };
    await draftService.saveProfileStateWithUser(draftUser, completedDraft, draftUser);
    assert.equal((await second.getProfileStateByUserId(draftUser.id, draftUser)).onboardingDraft, null);
    await assert.rejects(draftService.saveProfileState(draftUser, restoredDraft), { code: "STATE_CONFLICT" });
    await first.deleteUser(draftUser.id);
    step = "legacy-companion-import";
    const paidAppearance = companionCatalog.find((item) => item.available && item.price > 0 && item.companionKind);
    const legacy = { coins: paidAppearance.price + 7, xp: 120 };
    if (target.provider === "postgres") {
      const seed = new Pool({ connectionString: target.uri });
      try { await seed.query("UPDATE snapshots SET companion_json = $1 WHERE user_id = $2", [JSON.stringify(legacy), a.id]); }
      finally { await seed.end(); }
    } else {
      const seed = new MongoClient(target.uri);
      try { await seed.connect(); await seed.db(target.name).collection("states").updateOne({ userId: a.id }, { $set: { companion: legacy } }); }
      finally { await seed.close(); }
    }
    assert.equal((await first.companionProgress.reconcile(a.id)).state.coins, legacy.coins);
    step = "concurrent-companion-rewards-and-purchase";
    await first.addMealEntries(a.id, [{ id: `native-reward-${randomUUID()}`, quantity: 100, eatenAt: new Date().toISOString(),
      mealType: "snack", product: { id: "native-qa-food", name: "Synthetic QA food", nutrients: { calories: 100 } } }]);
    const rewardResults = await Promise.all([first.companionProgress.reconcile(a.id), second.companionProgress.reconcile(a.id)]);
    assert.equal(rewardResults.flatMap((item) => item.awardedEvents).filter((event) => event === "meal_added").length, 1);
    await Promise.all([first.companionProgress.select(a.id, paidAppearance.id), second.companionProgress.select(a.id, paidAppearance.id)]);
    assert.equal((await first.companionProgress.find(a.id)).state.coins, 9);
    assert.equal((await first.companionProgress.exportForUser(a.id)).receipts.filter((row) => row.event_type === "meal_added" && row.granted === 1).length, 1);
    await assert.rejects(async () => first.upsertCompanionState(a.id, { coins: 99999 }), { code: "COMPANION_UPGRADE_REQUIRED" });
    step = "concurrent-meal-command-conflicts-and-explicit-retry";
    const mealUser = { ...b, id: `nativeqa_${randomUUID()}`, email: `nativeqa-${randomUUID()}@example.test` };
    users.push(mealUser);
    await first.insertUser(mealUser);
    await first.upsertSnapshot(mealUser.id, { profile: createInitialProfileState(mealUser) });
    const mealBase = (await first.getSnapshotMetaByUserId(mealUser.id)).updatedAt;
    const foodCommands = ["first", "second"].map((id) => ({ id: `native-meal-${id}-${randomUUID()}`, quantity: 100,
      eatenAt: new Date().toISOString(), mealType: "lunch", product: { id: "native-meal-product", name: "Synthetic QA meal", nutrients: { calories: 100 } } }));
    const competingMeals = await Promise.allSettled([
      first.addMealEntries(mealUser.id, [foodCommands[0]], { baseVersion: mealBase }),
      second.addMealEntries(mealUser.id, [foodCommands[1]], { baseVersion: mealBase }),
    ]);
    assert.equal(competingMeals.filter((item) => item.status === "fulfilled").length, 1);
    assert.equal(competingMeals.find((item) => item.status === "rejected")?.reason?.code, "STATE_CONFLICT");
    const mealReceipt = await second.getMealStateReceiptByUserId(mealUser.id);
    assert.equal(mealReceipt.meal.items.length, 1);
    assert.ok(Date.parse(mealReceipt.meta.updatedAt) > Date.parse(mealBase));
    const remainingFood = foodCommands.find((item) => item.id !== mealReceipt.meal.items[0].id);
    await first.addMealEntries(mealUser.id, [remainingFood], { baseVersion: mealReceipt.meta.updatedAt });
    await second.addMealEntries(mealUser.id, [remainingFood]);
    const retriedReceipt = await first.getMealStateReceiptByUserId(mealUser.id);
    assert.equal(retriedReceipt.meal.items.length, 2);
    assert.ok(Date.parse(retriedReceipt.meta.updatedAt) > Date.parse(mealReceipt.meta.updatedAt));
    const restoredMealSnapshot = await second.getSnapshotByUserId(mealUser.id, mealUser);
    assert.deepEqual(restoredMealSnapshot.meal, retriedReceipt.meal);
    assert.equal(restoredMealSnapshot.updatedAt, retriedReceipt.meta.updatedAt);
    step = "meal-entry-drafts-concurrency-preservation-and-restart";
    const draftEntry = retriedReceipt.meal.items[0];
    const mealDraftInput = { product: draftEntry.product, quantityInput: "", mealType: "dinner", searchQuery: "Synthetic QA" };
    const mealDraftBase = retriedReceipt.meta.updatedAt;
    const mealDraftBodies = ["first", "second"].map((id) => ({ requestId: `native-draft-${id}-${randomUUID()}`, expectedRevision: null,
      originalEntry: draftEntry, input: mealDraftInput }));
    const draftResults = await Promise.allSettled([first, second].map((adapter, index) => adapter.mutateMealEntry(mealUser.id,
      requireMealEntryCommand("save", draftEntry.id, mealDraftBodies[index], { baseVersion: mealDraftBase }), { baseVersion: mealDraftBase })));
    assert.equal(draftResults.filter((item) => item.status === "fulfilled").length, 1);
    assert.equal(draftResults.find((item) => item.status === "rejected")?.reason?.code, "STATE_CONFLICT");
    const savedMealDraftReceipt = await second.getMealStateReceiptByUserId(mealUser.id);
    const savedMealDraft = savedMealDraftReceipt.meal.entryDrafts[0];
    assert.equal(savedMealDraft.quantityInput, "");
    assert.equal(savedMealDraftReceipt.meta.mealUpdatedAt, retriedReceipt.meta.mealUpdatedAt);
    assert.deepEqual(savedMealDraftReceipt.meal.items, retriedReceipt.meal.items);
    const winningBody = mealDraftBodies.find((body) => body.requestId === savedMealDraft.requestId);
    await second.mutateMealEntry(mealUser.id, requireMealEntryCommand("save", draftEntry.id, winningBody, { baseVersion: mealDraftBase }), { baseVersion: mealDraftBase });
    assert.deepEqual(await second.getMealStateReceiptByUserId(mealUser.id), savedMealDraftReceipt);
    await first.upsertMealState(mealUser.id, retriedReceipt.meal);
    await second.upsertSnapshot(mealUser.id, restoredMealSnapshot);
    assert.deepEqual((await second.getMealStateByUserId(mealUser.id)).entryDrafts, [savedMealDraft]);
    await first.close(); first = await createStorage(config);
    assert.deepEqual((await first.getMealStateByUserId(mealUser.id)).entryDrafts, [savedMealDraft]);
    const finishBase = (await first.getSnapshotMetaByUserId(mealUser.id)).updatedAt;
    const finishDraft = requireMealEntryCommand("apply", draftEntry.id, { ...winningBody, requestId: `native-finish-${randomUUID()}`,
      expectedRevision: savedMealDraft.revision, input: { ...mealDraftInput, quantityInput: "42" } }, { baseVersion: finishBase });
    await first.mutateMealEntry(mealUser.id, finishDraft, { baseVersion: finishBase });
    const finishedMealDraft = await second.getMealStateReceiptByUserId(mealUser.id);
    assert.equal(finishedMealDraft.meal.items.length, retriedReceipt.meal.items.length);
    assert.equal(finishedMealDraft.meal.items.find((item) => item.id === draftEntry.id).quantity, 42);
    assert.equal(finishedMealDraft.meal.entryDrafts.length, 0);
    await second.mutateMealEntry(mealUser.id, finishDraft, { baseVersion: finishBase });
    assert.deepEqual(await first.getMealStateReceiptByUserId(mealUser.id), finishedMealDraft);
    step = "product-intake-drafts-concurrency-preservation-and-restart";
    const intakeDraftId = `native-intake-draft-${randomUUID()}`;
    const intakeInput = { product: finishedMealDraft.meal.items[0].product, quantityInput: "", mealType: "lunch", origin: "barcode" };
    const intakeBase = finishedMealDraft.meta.updatedAt;
    const intakeBodies = ["first", "second"].map((id) => ({ requestId: `native-intake-${id}-${randomUUID()}`, expectedRevision: null, input: intakeInput }));
    const intakeResults = await Promise.allSettled([first, second].map((adapter, index) => adapter.mutateMealIntakeDraft(mealUser.id,
      requireMealIntakeCommand("save", intakeDraftId, intakeBodies[index], { baseVersion: intakeBase }), { baseVersion: intakeBase })));
    assert.equal(intakeResults.filter((item) => item.status === "fulfilled").length, 1);
    assert.equal(intakeResults.find((item) => item.status === "rejected")?.reason?.code, "STATE_CONFLICT");
    const intakeSaved = await second.getMealStateReceiptByUserId(mealUser.id);
    const pendingIntake = intakeSaved.meal.intakeDrafts[0];
    assert.equal(pendingIntake.quantityInput, "");
    assert.deepEqual(intakeSaved.meal.items, finishedMealDraft.meal.items);
    assert.equal(intakeSaved.meta.mealUpdatedAt, finishedMealDraft.meta.mealUpdatedAt);
    const winningIntakeBody = intakeBodies.find((body) => body.requestId === pendingIntake.requestId);
    await second.mutateMealIntakeDraft(mealUser.id, requireMealIntakeCommand("save", intakeDraftId, winningIntakeBody,
      { baseVersion: intakeBase }), { baseVersion: intakeBase });
    assert.deepEqual(await first.getMealStateReceiptByUserId(mealUser.id), intakeSaved);
    await first.upsertMealState(mealUser.id, { ...finishedMealDraft.meal, intakeDrafts: [], intakeDraftReceipts: [] });
    await second.upsertSnapshot(mealUser.id, { ...await first.getSnapshotByUserId(mealUser.id, mealUser),
      meal: { ...finishedMealDraft.meal, intakeDrafts: [], intakeDraftReceipts: [] } });
    await first.close(); first = await createStorage(config);
    assert.deepEqual((await first.getMealStateByUserId(mealUser.id)).intakeDrafts, [pendingIntake]);
    const intakeFinishBase = (await first.getSnapshotMetaByUserId(mealUser.id)).updatedAt;
    const intakePayload = { source: "barcode", product: pendingIntake.product, quantity: 175, mealType: pendingIntake.mealType,
      idempotencyKey: `native-intake-finish-${randomUUID()}`,
      draftCompletion: { draftId: intakeDraftId, expectedRevision: pendingIntake.revision, baseVersion: intakeFinishBase } };
    const intakeService = createStateService({ stateRepository: createStateRepository(first) });
    const intakeApplied = await intakeService.addProductIntake(mealUser, intakePayload, {}, { baseVersion: intakeFinishBase });
    assert.equal(intakeApplied.outcomes.mealAdded, true);
    assert.equal(intakeApplied.entry.quantity, 175);
    assert.equal(intakeApplied.entry.origin, pendingIntake.origin);
    const intakeFinished = await second.getMealStateReceiptByUserId(mealUser.id);
    assert.equal(intakeFinished.meal.items.length, finishedMealDraft.meal.items.length + 1);
    assert.equal(intakeFinished.meal.intakeDrafts.length, 0);
    await intakeService.addProductIntake(mealUser, intakePayload, {}, { baseVersion: intakeFinishBase });
    assert.deepEqual((await first.getMealStateByUserId(mealUser.id)).items, intakeFinished.meal.items);
    await assert.rejects(intakeService.addProductIntake(mealUser, { ...intakePayload, quantity: 176 }, {},
      { baseVersion: intakeFinishBase }), (error) => error.code === "STATE_CONFLICT");
    const finalDraftBase = (await first.getSnapshotMetaByUserId(mealUser.id)).updatedAt;
    await intakeService.saveMealIntakeDraft(mealUser, intakeDraftId, { requestId: `native-intake-again-${randomUUID()}`,
      expectedRevision: null, input: intakeInput }, { baseVersion: finalDraftBase });
    const finalDraftReceipt = await second.getMealStateReceiptByUserId(mealUser.id);
    await intakeService.discardMealIntakeDraft(mealUser, intakeDraftId, { requestId: `native-intake-discard-${randomUUID()}`,
      expectedRevision: finalDraftReceipt.meal.intakeDrafts[0].revision }, { baseVersion: finalDraftReceipt.meta.updatedAt });
    const discardedIntake = await first.getMealStateReceiptByUserId(mealUser.id);
    assert.deepEqual(discardedIntake.meal.items, intakeFinished.meal.items);
    assert.equal(discardedIntake.meal.intakeDrafts.length, 0);
    assert.equal(discardedIntake.meta.mealUpdatedAt, finalDraftReceipt.meta.mealUpdatedAt);
    await first.deleteUser(mealUser.id);
    step = "legacy-memory-import";
    await writeFile(join(directory, "assistant-memory.json"), JSON.stringify({ [a.id]: { goals: ["legacy QA goal"] } }));
    const memories = await createAssistantMemoryRepository({ storage: first, dataDir: directory, logger: quiet });
    const otherMemories = await createAssistantMemoryRepository({ storage: second, dataDir: directory, logger: quiet });
    assert.deepEqual((await memories.findByUserId(a.id)).goals, ["legacy QA goal"]);
    step = "concurrent-memory-writes";
    await Promise.all(Array.from({ length: 12 }, (_, index) => (index % 2 ? memories : otherMemories).upsert({ userId: a.id, goals: [`goal-${index}`] })));
    assert.equal((await memories.findByUserId(a.id)).goals.length, 13);
    const version = (await memories.findByUserId(a.id)).revision;
    await memories.replace(a.id, { goals: ["corrected QA goal"] }, version);
    await assert.rejects(otherMemories.replace(a.id, { goals: ["stale"] }, version), { code: "ASSISTANT_MEMORY_CONFLICT" });
    await memories.upsert({ userId: b.id, goals: ["Forget QA goal"] });
    const forgotten = await memories.forget(b.id, (await memories.findByUserId(b.id)).revision);
    assert.equal(await otherMemories.upsert({ userId: b.id, goals: ["must not revive"] }), null);
    assert.equal(forgotten.enabled, false);
    step = "two-account-consent-and-concurrent-messages";
    const community = createCommunityService({ communityRepository: first.community, logger: quiet });
    const peer = createCommunityService({ communityRepository: second.community, logger: quiet });
    for (const user of [a, b, moderator]) await community.saveProfile(user, { displayName: user.name, handle: `qa_${randomUUID().replaceAll("-", "").slice(0, 18)}`, discoverable: true });
    const requested = await community.requestFriend(a, { userId: b.id });
    const { connection } = await peer.respondRequest(b, requested.connection.requestId, "accept");
    await Promise.all(Array.from({ length: 12 }, (_, index) => (index % 2 ? community : peer).sendMessage(a, connection.id, {
      clientMessageId: `native-message-${index}`, text: `Synthetic message ${index}`,
    })));
    const sent = (await peer.listMessages(b, connection.id)).items;
    assert.equal(sent.length, 12); assert.equal(new Set(sent.map((message) => message.sequence)).size, 12);
    await community.sendMessage(a, connection.id, { clientMessageId: "native-message-0", text: "Synthetic message 0" });
    assert.equal((await peer.listMessages(b, connection.id)).items.length, 12);
    step = "transaction-rollback";
    await assert.rejects(async () => first.community.changePair({ actorId: a.id, peerId: b.id, pairId: connection.id }, ({ pair }) => ({
      pair: { ...pair, lastSequence: pair.lastSequence + 1 }, message: { ...sent[0], sequence: pair.lastSequence + 1, clientMessageId: "rollback-failure" }, result: {},
    })));
    assert.equal((await peer.listMessages(b, connection.id)).items.length, 12);
    step = "catalog-submission-concurrency-and-replay";
    const catalogFor = (adapter) => createPlatformService({ platformRepository: createPlatformRepository(adapter),
      config: { productSubmissionDailyLimit: 1 } });
    const catalogBody = { expectedUserId: a.id, requestId: `native-catalog-${randomUUID()}`, name: "Synthetic native catalog oats",
      unit: "g", calories: 100, protein: 4, fat: 2, carbs: 16.5 };
    const catalogResults = await Promise.all(Array.from({ length: 6 }, (_, index) =>
      catalogFor(index % 2 ? first : second).submitCatalogProduct(a, catalogBody)));
    const catalogItem = catalogResults[0].item;
    assert.ok(catalogResults.every((receipt) => receipt.item.id === catalogItem.id && receipt.acknowledgedRequestId === catalogBody.requestId));
    assert.equal((await catalogFor(second).listOwnCatalogProducts(a)).length, 1);
    assert.equal((await second.listAuditLogs(200)).filter((audit) => audit.targetId === catalogItem.id && audit.action === "catalog.product_submitted").length, 1);
    await assert.rejects(() => catalogFor(second).submitCatalogProduct(a, { ...catalogBody, name: "Changed native command" }), { code: "STATE_CONFLICT" });
    await assert.rejects(() => catalogFor(second).submitCatalogProduct(a, { ...catalogBody, requestId: `native-quota-${randomUUID()}` }), { code: "SUBMISSION_LIMIT_REACHED" });
    const catalogQuota = await Promise.allSettled([first, second].map((adapter) => catalogFor(adapter).submitCatalogProduct(b,
      { ...catalogBody, expectedUserId: b.id, requestId: `native-distinct-${randomUUID()}` })));
    assert.equal(catalogQuota.filter((receipt) => receipt.status === "fulfilled").length, 1);
    assert.equal(catalogQuota.find((receipt) => receipt.status === "rejected")?.reason?.code, "SUBMISSION_LIMIT_REACHED");
    step = "moderation-and-export";
    const reported = await peer.reportContent(b, { conversationId: connection.id, messageId: sent[0].id, reason: "Synthetic QA report", clientMessageId: "native-report-0001" });
    const platform = createPlatformService({ platformRepository: createPlatformRepository(first), communityModeration: first.communityModeration, config: {} });
    assert.ok((await platform.listContentReportsPage(moderator)).items.some((item) => item.id === reported.reportId));
    await platform.reviewCommunityReport(moderator, reported.reportId, { decision: "reviewed", expectedStatus: "open", note: "Synthetic QA decision" });
    assert.equal((await first.communityModeration.exportForUser(b.id)).messages.length, 12);
    step = "restart-and-forget-preservation";
    await first.close(); first = undefined;
    first = await createStorage({ ...config, communityV2Enabled: false });
    assert.equal((await catalogFor(first).submitCatalogProduct(a, catalogBody)).item.id, catalogItem.id);
    assert.equal(first.community, undefined);
    assert.equal((await first.assistantMemory.find(b.id)).enabled, false);
    assert.equal((await first.companionProgress.find(a.id)).state.coins, 9);
    assert.equal((await first.companionProgress.find(a.id)).appearanceKind, paidAppearance.companionKind);
    assert.equal((await first.communityModeration.exportForUser(b.id)).messages.length, 12);
    await assert.rejects(async () => first.upsertCommunityState(a.id, { messages: [] }), { code: "COMMUNITY_UPGRADE_REQUIRED" });
    step = "support-two-connections-and-concurrent-replies";
    await first.updateUserRole({ userId: moderator.id, role: "ADMIN" });
    const supportAdmin = { ...moderator, role: "ADMIN" };
    const support = createSupportService({ supportRepository: first.support, logger: quiet });
    const otherSupport = createSupportService({ supportRepository: second.support, logger: quiet });
    const { ticket: supportTicket } = await support.create(a, { category: "bug", language: "uk", subject: "Synthetic native QA",
      message: "Synthetic isolated support QA only.", clientRequestId: `native-support-${randomUUID()}` });
    await Promise.all(Array.from({ length: 6 }, (_, index) => (index % 2 ? support : otherSupport).reply(supportAdmin, supportTicket.id, {
      message: `Synthetic support reply ${index}`, clientRequestId: `native-support-reply-${index}`,
    }, true)));
    const supportThread = await otherSupport.get(a, supportTicket.id);
    assert.equal(supportThread.messages.length, 7);
    assert.equal(new Set(supportThread.messages.map((message) => message.sequence)).size, 7);
    assert.equal(supportThread.ticket.unread, true);
    await support.markRead(a, supportTicket.id, { sequence: supportThread.messages.at(-1).sequence });
    assert.equal((await otherSupport.get(a, supportTicket.id)).ticket.unread, false);
    await support.updateStatus(supportAdmin, supportTicket.id, { status: "closed" });
    await assert.rejects(() => otherSupport.reply(a, supportTicket.id, { message: "Closed support ticket must reject this." }), { code: "SUPPORT_CLOSED" });
    await first.updateUserRole({ userId: moderator.id, role: "MODERATOR" });
    step = "deletion-race-and-redaction";
    await Promise.allSettled([otherMemories.upsert({ userId: a.id, goals: ["racing deletion"] }), second.companionProgress.reconcile(a.id), first.deleteUser(a.id)]);
    assert.equal(await first.findUserById(a.id), null);
    assert.equal(await second.assistantMemory.find(a.id), null);
    assert.equal(await second.assistantMemory.mutate(a.id, () => ({ goals: ["orphan"] })), null);
    assert.equal(await second.companionProgress.reconcile(a.id), null);
    assert.deepEqual(await second.companionProgress.exportForUser(a.id), { progress: null, receipts: [] });
    assert.ok((await first.communityModeration.exportForUser(b.id)).messages.every((message) => message.senderId !== a.id || message.deleted && message.text === ""));
    assert.equal(await second.support.ticket(supportTicket.id), null);
    assert.deepEqual((await second.support.exportForUser(a.id)), { tickets: [], messages: [] });
    result = { provider: target.provider, passed: true, independentConnections: 2, concurrentMemoryWrites: 12, concurrentMessages: 12,
      rollback: true, restart: true, forgetting: true, deletionRace: true, companionRewards: true, companionConcurrentPurchase: true,
      mealConflicts: true, mealReceipts: true, mealIdempotency: true,
      catalogConcurrentRequests: 6, catalogReplay: true, catalogDailyLimit: true, catalogRestart: true,
      supportConcurrentReplies: 6, supportReadPersistence: true, supportDeletion: true, productionUsed: false };
  } catch (error) {
    const safe = new Error(`NATIVE_ACCEPTANCE_FAILED at ${step}`);
    safe.code = "NATIVE_ACCEPTANCE_FAILED"; safe.step = step; safe.driverCode = String(error.code ?? "ASSERTION_OR_STORAGE_FAILURE").slice(0, 60);
    failure = safe;
  } finally {
    const owner = first ?? second;
    let cleanupFailed = false;
    if (owner) for (const user of users) {
      try { await owner.deleteUser(user.id); } catch { cleanupFailed = true; }
    }
    for (const storage of [first, second]) {
      try { await storage?.close(); } catch { cleanupFailed = true; }
    }
    if (directory) {
      if (dirname(directory) !== resolve(tmpdir()) || !basename(directory).startsWith("smart-nutrition-native-qa-")) cleanupFailed = true;
      else try { await rm(directory, { recursive: true, force: true }); } catch { cleanupFailed = true; }
    }
    if (cleanupFailed) {
      const error = new Error("NATIVE_QA_CLEANUP_FAILED");
      error.code = "NATIVE_QA_CLEANUP_FAILED"; error.step = "cleanup";
      if (failure) failure.cleanupFailed = true;
      else failure = error;
    }
  }
  if (failure) throw failure;
  return result;
};

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try { console.log(JSON.stringify(await runNativeStorageAcceptance(readNativeQaConfig()))); }
  catch (error) {
    console.error(JSON.stringify({ passed: false, code: error.code ?? "NATIVE_QA_FAILED", step: error.step ?? "configuration", driverCode: error.driverCode, cleanupFailed: error.cleanupFailed }));
    process.exitCode = 1;
  }
}
