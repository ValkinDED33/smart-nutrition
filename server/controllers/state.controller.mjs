import { AuthApiError, StateApiError, PlatformApiError, calculateMealTotalNutrients } from "../lib/domain.mjs";
import { publicCompanionState } from "../services/companionProgressPolicy.mjs";
import { readJsonBody, sendError, sendJson } from "../lib/http.mjs";

const createDateKey = (date = new Date()) => date.toISOString().slice(0, 10);

const assertStateRequestOwner = (auth, url, required = false) => {
  const expectedUserId = url?.searchParams.get("expectedUserId");
  if ((required || (expectedUserId !== undefined && expectedUserId !== null)) && expectedUserId !== auth.user.id) {
    throw new AuthApiError("FORBIDDEN", "Account changed. Reopen this action.");
  }
};

const normalizeWaterGoal = (waterState) =>
  Math.min(
    Math.max(
      Math.round(Number(waterState?.dailyWaterGoal ?? waterState?.dailyTargetMl ?? 2000) || 2000),
      2000
    ),
    3000
  );

const normalizeWaterApiState = (waterState, dateKey = createDateKey()) => {
  const dailyWaterGoal = normalizeWaterGoal(waterState);
  const consumedMl =
    waterState?.lastLoggedOn === dateKey
      ? Math.max(Math.round(Number(waterState?.consumedMl ?? 0) || 0), 0)
      : 0;
  const history = Array.isArray(waterState?.history) ? waterState.history : [];
  const historyEntry = {
    date: dateKey,
    consumedMl,
    targetMl: dailyWaterGoal,
    updatedAt: new Date().toISOString(),
  };

  return {
    ...waterState,
    dailyWaterGoal,
    consumedMl,
    lastLoggedOn: dateKey,
    history: [
      historyEntry,
      ...history.filter((entry) => entry?.date !== dateKey),
    ].slice(0, 30),
  };
};

const toWaterTodayResponse = (waterState) => {
  const dailyWaterGoal = normalizeWaterGoal(waterState);
  const consumedMl = Math.max(Math.round(Number(waterState?.consumedMl ?? 0) || 0), 0);

  return {
    date: waterState?.lastLoggedOn ?? createDateKey(),
    consumedMl,
    dailyWaterGoal,
    remainingMl: Math.max(dailyWaterGoal - consumedMl, 0),
    progress: dailyWaterGoal > 0 ? Math.min(consumedMl / dailyWaterGoal, 1) : 0,
    glassSizeMl: Math.max(Math.round(Number(waterState?.glassSizeMl ?? 250) || 250), 100),
  };
};

const getTodayMealEntries = (mealState, dateKey = createDateKey()) =>
  (Array.isArray(mealState?.items) ? mealState.items : []).filter((item) =>
    String(item?.eatenAt ?? "").startsWith(dateKey)
  );

const summarizeMealEntries = (entries) => ({
  items: entries,
  totalNutrients: calculateMealTotalNutrients(entries),
});

const normalizeMealEntriesPayload = (body) => {
  if (Array.isArray(body?.entries)) {
    return body.entries;
  }

  if (Array.isArray(body)) {
    return body;
  }

  return [body];
};

const toCatalogPayloadFromProduct = (product) => ({
  name: product.name,
  brand: product.brand,
  barcode: product.barcode,
  category: product.category ?? product.facts?.foodGroup,
  imageUrl:
    typeof product.imageUrl === "string" && /^https?:\/\//i.test(product.imageUrl)
      ? product.imageUrl
      : undefined,
  calories: Number(product.nutrients?.calories ?? 0),
  protein: Number(product.nutrients?.protein ?? 0),
  fat: Number(product.nutrients?.fat ?? 0),
  carbs: Number(product.nutrients?.carbs ?? 0),
  unit: product.unit ?? "g",
});

const getWeightHistory = (profileState) =>
  Array.isArray(profileState?.weightHistory) ? profileState.weightHistory : [];

export const createStateController = ({
  stateService,
  platformService,
  photoAnalysisService,
  bodyLimitBytes,
  getSyncContext,
  broadcastStateMeta,
}) => {
  const companionPayload = async (user) => {
    try {
      const companion = await stateService.getCompanionState(user);
      return companion ? { companion, companionSync: "confirmed" } : { companionSync: "pending" };
    }
    catch { return { companionSync: "pending" }; }
  };
  const sendCompanionProgress = async ({ request, response, auth, params }, selectItem) => {
    if (decodeURIComponent(params.expectedUserId) !== auth.user.id) throw new AuthApiError("FORBIDDEN", "Account changed. Reopen this action.");
    const method = selectItem ? stateService.selectCompanionItem : stateService.reconcileCompanionProgress;
    if (!method) throw new StateApiError("COMPANION_PROGRESS_UNAVAILABLE", "Companion progress is temporarily unavailable.");
    const body = await readJsonBody(request, bodyLimitBytes);
    if (!selectItem && (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length)) throw new StateApiError("INVALID_COMPANION_ACTION", "Progress is calculated from saved actions.");
    const result = selectItem ? await method(auth.user, body) : await method(auth.user);
    response.setHeader("Cache-Control", "no-store");
    await broadcastStateMeta(auth.user);
    sendJson(response, 200, { userId: auth.user.id, companion: publicCompanionState(result, auth.user.id),
      companionKind: result.appearanceKind, awardedEvents: result.awardedEvents ?? [], changed: result.changed ?? false,
      revision: result.revision, meta: await stateService.getSnapshotMeta(auth.user) });
  };
  const sendSavedMeta = async (response, user, payload = {}) => {
    await broadcastStateMeta(user);
    sendJson(response, 200, {
      ok: true,
      ...payload,
      ...(await companionPayload(user)),
      meta: await stateService.getSnapshotMeta(user),
    });
  };

  const sendSavedMeal = async (response, user, statusCode = 200, payload = {}) => {
    await broadcastStateMeta(user);
    const companion = await companionPayload(user);
    const receipt = await stateService.getMealStateReceipt(user);
    const intakeEntry = payload.entry ? receipt.meal.items.find((item) => item.id === payload.entry.id) : null;
    sendJson(response, statusCode, {
      ok: true,
      ...payload,
      ...companion,
      ...(payload.entry ? { entry: intakeEntry ?? payload.entry, outcomes: { ...payload.outcomes,
        mealAdded: Boolean(intakeEntry), librarySaved: payload.outcomes?.librarySaved === true &&
          receipt.meal.savedProducts?.some((item) => item.id === payload.product?.id) === true } } : {}),
      meal: receipt.meal,
      meta: receipt.meta,
    });
  };

  const mutateMealEntry = async ({ request, response, auth, url, params }, method, isIntake, idKey = "entryId") => {
    assertStateRequestOwner(auth, url, true);
    const body = await readJsonBody(request, bodyLimitBytes);
    await stateService[method](auth.user, decodeURIComponent(params[idKey]), body, getSyncContext(request));
    if (isIntake) {
      await sendSavedMeal(response, auth.user);
      return;
    }
    await broadcastStateMeta(auth.user);
    const receipt = await stateService.getMealStateReceipt(auth.user);
    response.setHeader("Cache-Control", "no-store");
    sendJson(response, 200, { ok: true, meal: receipt.meal, meta: receipt.meta });
  };

  const getStatsSummary = async (user) => {
    const profileState = await stateService.getProfileState(user);
    const waterState = normalizeWaterApiState(await stateService.getWaterState(user));
    const mealState = await stateService.getMealState(user);
    const todayMeals = getTodayMealEntries(mealState);
    const mealSummary = summarizeMealEntries(todayMeals);
    const weightHistory = getWeightHistory(profileState);
    const latestWeight = weightHistory.at(-1)?.weight ?? user.weight ?? null;

    return {
      date: createDateKey(),
      calories: {
        consumed: Math.round(mealSummary.totalNutrients.calories ?? 0),
        goal: Math.round(Number(profileState?.dailyCalories ?? 0) || 0),
        remaining: Math.max(
          Math.round(Number(profileState?.dailyCalories ?? 0) || 0) -
            Math.round(mealSummary.totalNutrients.calories ?? 0),
          0
        ),
      },
      water: toWaterTodayResponse(waterState),
      meals: {
        count: todayMeals.length,
        totalNutrients: mealSummary.totalNutrients,
      },
      weight: {
        current: latestWeight,
        historyCount: weightHistory.length,
      },
    };
  };

  const getStatsTrends = async (user) => {
    const profileState = await stateService.getProfileState(user);
    const waterState = await stateService.getWaterState(user);
    const mealState = await stateService.getMealState(user);
    const mealCaloriesByDate = new Map();

    (Array.isArray(mealState?.items) ? mealState.items : []).forEach((entry) => {
      const date = String(entry?.eatenAt ?? "").slice(0, 10);

      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return;
      }

      const calories = Number(entry?.product?.nutrients?.calories ?? 0) *
        (Number(entry?.quantity ?? 0) / 100);
      mealCaloriesByDate.set(date, (mealCaloriesByDate.get(date) ?? 0) + calories);
    });

    return {
      water: Array.isArray(waterState?.history) ? waterState.history : [],
      weight: getWeightHistory(profileState),
      calories: [...mealCaloriesByDate.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([date, calories]) => ({
          date,
          calories: Math.round(calories),
        })),
    };
  };

  return {
    getWaterToday: async ({ response, auth }) => {
      const waterState = normalizeWaterApiState(await stateService.getWaterState(auth.user));
      sendJson(response, 200, toWaterTodayResponse(waterState));
    },

    addWater: async ({ request, response, auth }) => {
      const body = await readJsonBody(request, bodyLimitBytes);
      const amountMl = Math.max(
        Math.round(Number(body?.amountMl ?? body?.ml ?? body?.value ?? 250) || 250),
        0
      );
      const currentWaterState = normalizeWaterApiState(await stateService.getWaterState(auth.user));
      const nextWaterState = normalizeWaterApiState({
        ...currentWaterState,
        consumedMl: currentWaterState.consumedMl + amountMl,
      });

      await stateService.saveWaterState(auth.user, nextWaterState, getSyncContext(request));
      await broadcastStateMeta(auth.user);
      sendJson(response, 201, toWaterTodayResponse(nextWaterState));
    },

    getWaterHistory: async ({ response, auth }) => {
      const waterState = normalizeWaterApiState(await stateService.getWaterState(auth.user));
      sendJson(response, 200, { items: waterState.history });
    },

    getTodayMeals: async ({ response, auth }) => {
      const mealState = await stateService.getMealState(auth.user);
      sendJson(response, 200, summarizeMealEntries(getTodayMealEntries(mealState)));
    },

    addMeals: async ({ request, response, auth }) => {
      const body = await readJsonBody(request, bodyLimitBytes);
      await stateService.addMealEntries(
        auth.user,
        { entries: normalizeMealEntriesPayload(body) },
        getSyncContext(request)
      );
      await broadcastStateMeta(auth.user);
      sendJson(
        response,
        201,
        summarizeMealEntries(getTodayMealEntries(await stateService.getMealState(auth.user)))
      );
    },

    searchProducts: async ({ response, auth, url }) => {
      sendJson(response, 200, {
        items: await platformService.listVisibleCatalogProducts(auth.user, {
          status: url.searchParams.get("status"),
          search: url.searchParams.get("q") ?? url.searchParams.get("search") ?? "",
          limit: url.searchParams.get("limit") ?? undefined,
        }),
      });
    },

    listSharedRecipes: async ({ response, auth, url }) => {
      assertStateRequestOwner(auth, url, true); response.setHeader("Cache-Control", "no-store");
      sendJson(response, 200, await platformService.listRecipePublications(auth.user, "public", {
        expectedUserId: url.searchParams.get("expectedUserId"), search: url.searchParams.get("q") ?? "", afterId: url.searchParams.get("after") ?? "",
      }));
    },
    listOwnRecipePublications: async ({ response, auth, url }) => {
      assertStateRequestOwner(auth, url, true); response.setHeader("Cache-Control", "no-store");
      sendJson(response, 200, await platformService.listRecipePublications(auth.user, "own", {
        expectedUserId: url.searchParams.get("expectedUserId"), afterId: url.searchParams.get("after") ?? "",
      }));
    },
    getOwnRecipePublication: async ({ response, auth, url, params }) => {
      assertStateRequestOwner(auth, url, true); response.setHeader("Cache-Control", "no-store");
      let sourceId;
      try { sourceId = decodeURIComponent(params.sourceTemplateId); } catch { throw new PlatformApiError("INVALID_FOOD_SUBMISSION", "Invalid source dish."); }
      sendJson(response, 200, await platformService.getOwnRecipePublication(auth.user, sourceId, url.searchParams.get("expectedUserId")));
    },
    submitRecipePublication: async ({ request, response, auth, url }) => {
      assertStateRequestOwner(auth, url, true); const body = await readJsonBody(request, bodyLimitBytes);
      response.setHeader("Cache-Control", "no-store");
      sendJson(response, 200, await platformService.submitRecipePublication(auth.user, body));
    },
    withdrawRecipePublication: async ({ request, response, auth, url, params }) => {
      assertStateRequestOwner(auth, url, true); const body = await readJsonBody(request, bodyLimitBytes);
      response.setHeader("Cache-Control", "no-store");
      sendJson(response, 200, await platformService.withdrawRecipePublication(auth.user, params.publicationId, body));
    },

    getWeightHistory: async ({ response, auth }) => {
      sendJson(response, 200, {
        items: getWeightHistory(await stateService.getProfileState(auth.user)),
      });
    },

    addWeight: async ({ request, response, auth }) => {
      const body = await readJsonBody(request, bodyLimitBytes);
      const weight = Number(body?.weight);

      if (!Number.isFinite(weight) || weight <= 0) {
        sendError(response, 400, "INVALID_WEIGHT", "Weight must be a positive number.");
        return;
      }

      const profileState = await stateService.getProfileState(auth.user);
      const nextEntry = {
        date:
          typeof body?.date === "string" && body.date.trim()
            ? body.date.trim()
            : new Date().toISOString(),
        weight,
      };
      const nextProfileState = {
        ...profileState,
        weightHistory: [...getWeightHistory(profileState), nextEntry].slice(-180),
      };

      await stateService.saveProfileState(auth.user, nextProfileState, getSyncContext(request));
      await broadcastStateMeta(auth.user);
      sendJson(response, 201, nextEntry);
    },

    getStatsSummary: async ({ response, auth }) => {
      sendJson(response, 200, await getStatsSummary(auth.user));
    },

    getStatsTrends: async ({ response, auth }) => {
      sendJson(response, 200, await getStatsTrends(auth.user));
    },

    getAccess: ({ response, auth }) => {
      sendJson(response, 200, platformService.getAccessOverview(auth.user));
    },

    getSnapshot: async ({ response, auth, url }) => {
      assertStateRequestOwner(auth, url);
      sendJson(response, 200, await stateService.getSnapshot(auth.user));
    },

    getSnapshotMeta: async ({ response, auth }) => {
      sendJson(response, 200, await stateService.getSnapshotMeta(auth.user));
    },

    saveSnapshot: async ({ request, response, auth }) => {
      const body = await readJsonBody(request, bodyLimitBytes);
      await stateService.saveSnapshot(auth.user, body, getSyncContext(request));
      await sendSavedMeta(response, auth.user);
    },

    getProfileState: async ({ response, auth }) => {
      sendJson(response, 200, await stateService.getProfileState(auth.user));
    },

    saveProfileState: async ({ request, response, auth }) => {
      const body = await readJsonBody(request, bodyLimitBytes);
      if (body?.expectedUserId !== undefined && body.expectedUserId !== auth.user.id) throw new AuthApiError("FORBIDDEN", "Account changed. Reopen this action.");
      const profile = body && typeof body === "object" && !Array.isArray(body)
        ? Object.fromEntries(Object.entries(body).filter(([key]) => key !== "expectedUserId")) : body;
      await stateService.saveProfileState(auth.user, profile, getSyncContext(request));
      await sendSavedMeta(response, auth.user, { profile: await stateService.getProfileState(auth.user) });
    },

    getMealState: async ({ response, auth }) => {
      sendJson(response, 200, await stateService.getMealState(auth.user));
    },

    saveMealState: async ({ request, response, auth, url }) => {
      assertStateRequestOwner(auth, url);
      const body = await readJsonBody(request, bodyLimitBytes);
      await stateService.saveMealState(auth.user, body, getSyncContext(request));
      await sendSavedMeal(response, auth.user);
    },

    getWaterState: async ({ response, auth }) => {
      sendJson(response, 200, await stateService.getWaterState(auth.user));
    },

    saveWaterState: async ({ request, response, auth, url }) => {
      assertStateRequestOwner(auth, url);
      const body = await readJsonBody(request, bodyLimitBytes);
      await stateService.saveWaterState(auth.user, body, getSyncContext(request));
      await sendSavedMeta(response, auth.user);
    },

    getFridgeState: async ({ response, auth }) => {
      sendJson(response, 200, await stateService.getFridgeState(auth.user));
    },

    saveFridgeState: async ({ request, response, auth, url }) => {
      assertStateRequestOwner(auth, url);
      const body = await readJsonBody(request, bodyLimitBytes);
      await stateService.saveFridgeState(auth.user, body, getSyncContext(request));
      await sendSavedMeta(response, auth.user);
    },

    getCommunityState: async ({ response, auth }) => {
      sendJson(response, 200, await stateService.getCommunityState(auth.user));
    },

    saveCommunityState: async ({ request, response, auth }) => {
      const body = await readJsonBody(request, bodyLimitBytes);
      const community = await stateService.saveCommunityState(
        auth.user,
        body,
        getSyncContext(request)
      );
      await sendSavedMeta(response, auth.user, { community });
    },

    getCompanionState: async ({ response, auth }) => {
      sendJson(response, 200, await stateService.getCompanionState(auth.user));
    },

    saveCompanionState: async ({ request, response, auth }) => {
      const body = await readJsonBody(request, bodyLimitBytes);
      await stateService.saveCompanionState(auth.user, body, getSyncContext(request));
      await sendSavedMeta(response, auth.user);
    },

    reconcileCompanionProgress: (context) => sendCompanionProgress(context, false),
    selectCompanionItem: (context) => sendCompanionProgress(context, true),

    addMealEntries: async ({ request, response, auth, url }) => {
      assertStateRequestOwner(auth, url);
      const body = await readJsonBody(request, bodyLimitBytes);
      await stateService.addMealEntries(auth.user, body, getSyncContext(request));
      await sendSavedMeal(response, auth.user, 201);
    },

    saveMealEntryDraft: (context) => mutateMealEntry(context, "saveMealEntryDraft", false),
    discardMealEntryDraft: (context) => mutateMealEntry(context, "discardMealEntryDraft", false),
    updateMealEntry: (context) => mutateMealEntry(context, "updateMealEntry", true),
    saveMealIntakeDraft: (context) => mutateMealEntry(context, "saveMealIntakeDraft", false, "draftId"),
    discardMealIntakeDraft: (context) => mutateMealEntry(context, "discardMealIntakeDraft", false, "draftId"),

    addProductIntake: async ({ request, response, auth, url }) => {
      assertStateRequestOwner(auth, url);
      const body = await readJsonBody(request, bodyLimitBytes);
      const result = await stateService.addProductIntake(
        auth.user,
        body,
        {
          resolveProduct: async ({ barcode, query }) => {
            const search = barcode || query;

            if (!search) {
              return null;
            }

            const products = await platformService.listVisibleCatalogProducts(auth.user, {
              search,
              limit: 18,
            });

            if (barcode) {
              return (
                products.find(
                  (product) => String(product.barcode ?? "").replace(/\D/g, "") === barcode
                ) ?? null
              );
            }

            return products[0] ?? null;
          },
          submitCatalog: (product, requestId) =>
            platformService.submitCatalogProduct(auth.user, { ...toCatalogPayloadFromProduct(product), requestId, expectedUserId: auth.user.id }),
        },
        getSyncContext(request)
      );
      await sendSavedMeal(response, auth.user, 201, result);
    },

    deleteMealEntry: async ({ request, response, auth, params, url }) => {
      assertStateRequestOwner(auth, url);
      await stateService.removeMealEntry(
        auth.user,
        decodeURIComponent(params.entryId),
        getSyncContext(request)
      );
      await sendSavedMeal(response, auth.user);
    },

    addMealTemplate: async ({ request, response, auth, url }) => {
      assertStateRequestOwner(auth, url);
      const body = await readJsonBody(request, bodyLimitBytes);
      await stateService.addMealTemplate(auth.user, body, getSyncContext(request));
      await sendSavedMeal(response, auth.user, 201);
    },

    deleteMealTemplate: async ({ request, response, auth, params, url }) => {
      assertStateRequestOwner(auth, url);
      await stateService.deleteMealTemplate(
        auth.user,
        decodeURIComponent(params.templateId),
        getSyncContext(request)
      );
      await sendSavedMeal(response, auth.user);
    },

    upsertMealProduct: async ({ request, response, auth, params, url }) => {
      assertStateRequestOwner(auth, url);
      const body = await readJsonBody(request, bodyLimitBytes);
      await stateService.upsertMealProduct(
        auth.user,
        params.bucket,
        body,
        getSyncContext(request)
      );
      await sendSavedMeal(response, auth.user);
    },

    removeMealProduct: async ({ request, response, auth, params, url }) => {
      assertStateRequestOwner(auth, url);
      await stateService.removeMealProduct(
        auth.user,
        params.bucket,
        decodeURIComponent(params.productKey),
        getSyncContext(request)
      );
      await sendSavedMeal(response, auth.user);
    },

    analyzePhoto: async ({ request, response, auth, url }) => {
      assertStateRequestOwner(auth, url);
      const body = await readJsonBody(request, bodyLimitBytes);
      sendJson(
        response,
        200,
        await photoAnalysisService.analyzePhoto(
          await stateService.getProfileState(auth.user),
          body,
          {
            mealState: await stateService.getMealState(auth.user),
          }
        )
      );
    },

    listFoods: async ({ response, auth, url }) => {
      sendJson(response, 200, {
        items: await platformService.listVisibleCatalogProducts(auth.user, {
          status: url.searchParams.get("status"),
          search: url.searchParams.get("search") ?? "",
          limit: url.searchParams.get("limit") ?? undefined,
        }),
      });
    },

    listOwnFoodSubmissions: async ({ response, auth, url }) => {
      assertStateRequestOwner(auth, url); response.setHeader("Cache-Control", "no-store");
      sendJson(response, 200, {
        viewerUserId: auth.user.id,
        items: await platformService.listOwnCatalogProducts(auth.user, {
          status: url.searchParams.get("status"),
          search: url.searchParams.get("search") ?? "",
          limit: url.searchParams.get("limit") ?? undefined,
        }),
      });
    },

    findFoodDuplicates: async ({ response, auth, url }) => {
      assertStateRequestOwner(auth, url); response.setHeader("Cache-Control", "no-store");
      sendJson(response, 200, {
        viewerUserId: auth.user.id,
        items: await platformService.findCatalogDuplicates(auth.user, {
          name: url.searchParams.get("name") ?? "",
          barcode: url.searchParams.get("barcode") ?? "",
          limit: url.searchParams.get("limit") ?? undefined,
        }),
      });
    },

    submitFoodSubmission: async ({ request, response, auth, url }) => {
      assertStateRequestOwner(auth, url, true);
      const body = await readJsonBody(request, bodyLimitBytes);
      if (body?.expectedUserId !== auth.user.id) throw new AuthApiError("FORBIDDEN", "Account changed. Reopen this action.");
      response.setHeader("Cache-Control", "no-store");
      sendJson(response, 201, { ...await platformService.submitCatalogProduct(auth.user, body), viewerUserId: auth.user.id });
    },
  };
};
