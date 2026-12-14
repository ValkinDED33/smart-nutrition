import { useEffect, useMemo, useState } from "react";
import { useCurrentDate } from "@shared/lib/useCurrentDate";
import { Link } from "react-router-dom";
import { ArrowUpRight, BookOpen } from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import { useQueries } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import type { RootState, AppDispatch } from "../../app/store";
import { selectMealItems } from "./selectors";
import { useLanguage } from "../../shared/language";
import type { AppLanguage } from "../../shared/types/i18n";
import { addDays, getLocalDateKey } from "../../shared/lib/date";
import { recipes } from "@domain/meal/recipes";
import { getRecipeDisplayText } from "@domain/meal/recipeDisplay";
import {
  productMatchesPreferences,
  recipeMatchesPreferences,
} from "@domain/user/preferences";
import { addMealEntriesToCloud } from "./mealCloudSync";
import type { MealEntry } from "@domain/meal/types";
import type { Product } from "@domain/products/types";
import { getProductDisplayName } from "@domain/products/productDisplay";
import type { NutritionPreferences } from "@domain/profile/types";
import { calculateMacroTargets } from "@domain/profile/macroTargets";
import { buildDailyContext } from "@domain/meal/dailyContext";
import { buildAssistantPersonalizationPlan } from "@core/assistant/personalizationPlan";
import { searchProducts } from "../../shared/api/products";
import { captureRemoteStateOwner } from "@shared/lib/remoteStateCache";
import { useMealActionFeedback } from "./useMealActionFeedback";
import { trackRuntimeEvent } from "@integration/runtime/analyticsEvent";
import { getFridgeRecipeSuggestions } from "../fridge/fridgeRecipeModel";

const EGGS_QUERY = "eggs";
const GREEK_YOGURT_QUERY = "greek yogurt";
const createRecommendationTimestamp = () => new Date().toISOString();
const MOBILE_RECOMMENDATION_RAIL = {
  display: { xs: "flex", md: "block" },
  overflowX: { xs: "auto", md: "visible" },
  scrollSnapType: { xs: "x proximity", md: "none" },
  mx: { xs: -1, md: 0 },
  px: { xs: 1, md: 0 },
  pb: { xs: 0.5, md: 0 },
};

const recommendationCopy = {
  uk: {
    fridgeAction: "Рецепти з мого холодильника",
    fridgeReason: "Є рецепти зі збереженими інгредієнтами, що відповідають вашим харчовим уподобанням.",
    priority: "Пріоритет",
    onTrack: "У нормі",
    insight: "Підказка",
    todayFitTitle: "Сьогодні вам підійде",
    todayFitDetail: (meal: string) =>
      `Контекст дня підказує наступний слот: ${meal}. Рекомендації нижче враховують сьогодні, учора і тижневий ритм.`,
    recipePromptTitle: (calories: number) =>
      `Хочете рецепт на ~${calories.toFixed(0)} ккал?`,
    recipePromptDetail: (title: string) =>
      `Під поточний зазор добре лягає рецепт: ${title}. Його можна додати одразу в щоденник.`,
    fallbackProteinFoods: "пісні білкові продукти",
    fallbackFiberFoods: "овочі та фрукти",
    proteinGapTitle: (gap: number) => `Бракує білка: ${gap.toFixed(0)} г`,
    proteinGapDetail: (foods: string) =>
      `Сьогодні білка поки замало. Додайте один цільовий прийом їжі або перекус уже зараз. Найкращі варіанти під ваші вподобання: ${foods}.`,
    fiberLowTitle: "Клітковини все ще мало",
    fiberLowDetail: (foods: string) =>
      `Овочів, фруктів і продуктів із вищим вмістом клітковини поки не вистачає. Корисні варіанти: ${foods}.`,
    cutCorrectionTitle: (surplus: number) =>
      `Корекція на сушці: +${surplus.toFixed(0)} ккал`,
    cutCorrectionDetail:
      "Зробіть наступний прийом їжі легшим: нежирний білок, овочі та без зайвих калорійних додатків.",
    bulkPushTitle: (remaining: number) =>
      `Для набору залишилось: ${remaining.toFixed(0)} ккал`,
    bulkPushDetail:
      "Сьогодні вам ще потрібно більше енергії. Додайте один щільний перекус із білком і вуглеводами до кінця дня.",
    driftTitle: (delta: number) =>
      `Відхилення за 7 днів: ${Math.abs(delta).toFixed(0)} ккал`,
    driftAuto:
      "Автоматична адаптація вже ввімкнена, тож продовжуйте стабільно вести записи, а ціль підлаштується під тренд.",
    driftManual:
      "Ваш середній тижневий показник відхиляється від цілі. Варто або скоригувати калорійність, або точніше контролювати порції.",
    weakDataTitle: "Даних поки замало",
    weakDataDetail: (loggedDays: number) =>
      `Лише ${loggedDays} із останніх 7 днів мають записи про харчування. За стабільнішого трекінгу рекомендації стануть значно точнішими.`,
    incompleteDayTitle: "Сьогоднішній день ще неповний",
    incompleteDayDetail:
      "Сьогодні у вас поки замало записаних прийомів їжі. Додайте пропущені записи, перш ніж різко коригувати калорійність.",
    weeklyBalancedTitle: "Тижневий баланс виглядає стабільно",
    weeklyBalancedDetail:
      "Споживання тримається близько до цілі, а білок у здоровому діапазоні. Збережіть схожу структуру і сьогодні.",
    todayBalancedTitle: "Сьогодні все виглядає збалансовано",
    todayBalancedDetail:
      "Калорії та макроси поки виглядають рівно. Збережіть подібну якість і розмір порції в наступному прийомі їжі.",
    personalFocusTitle: (friction: string) => `Особистий напрям: ${friction}`,
    personalFocusDetail: (motivation: string, hint: string) =>
      `Стиль підтримки: ${motivation}. ${hint}`,
    addAction: (quantity: number, unit: string, productName: string) =>
      `Додати ${quantity.toFixed(0)} ${unit === "piece" ? "шт." : unit === "ml" ? "мл" : "г"} ${productName}`,
    addRecipeAction: (title: string) => `Додати рецепт: ${title}`,
    savingMeal: "Зберігаємо рекомендацію в щоденник...",
    confirmedMeal: "Рекомендацію додано до щоденника.",
    failedMeal: "Не вдалося зберегти рекомендацію.",
    retry: "Спробувати ще раз",
  },
  pl: {
    fridgeAction: "Przepisy z mojej lodówki",
    fridgeReason: "Są przepisy z zapisanymi składnikami zgodne z Twoimi preferencjami żywieniowymi.",
    priority: "Priorytet",
    onTrack: "W normie",
    insight: "Wskazówka",
    todayFitTitle: "Dziś najlepiej pasuje",
    todayFitDetail: (meal: string) =>
      `Kontekst dnia wskazuje kolejny slot: ${meal}. Poniższe rekomendacje biorą pod uwagę dziś, wczoraj i rytm tygodnia.`,
    recipePromptTitle: (calories: number) =>
      `Chcesz przepis na ~${calories.toFixed(0)} kcal?`,
    recipePromptDetail: (title: string) =>
      `Do obecnego zapasu dobrze pasuje przepis: ${title}. Możesz dodać go od razu do dziennika.`,
    fallbackProteinFoods: "chude źródła białka",
    fallbackFiberFoods: "warzywa i owoce",
    proteinGapTitle: (gap: number) => `Brakuje białka: ${gap.toFixed(0)} g`,
    proteinGapDetail: (foods: string) =>
      `Dziś masz jeszcze za mało białka. Dodaj jeden konkretny posiłek lub przekąskę już teraz. Najlepsze opcje pod Twoje preferencje: ${foods}.`,
    fiberLowTitle: "Błonnika nadal jest za mało",
    fiberLowDetail: (foods: string) =>
      `Wciąż brakuje warzyw, owoców i produktów z większą ilością błonnika. Pomocne opcje: ${foods}.`,
    cutCorrectionTitle: (surplus: number) =>
      `Korekta na redukcji: +${surplus.toFixed(0)} kcal`,
    cutCorrectionDetail:
      "Kolejny posiłek utrzymaj lekki: chude białko, warzywa i bez dodatkowych kalorii.",
    bulkPushTitle: (remaining: number) =>
      `Na masę zostało: ${remaining.toFixed(0)} kcal`,
    bulkPushDetail:
      "Dziś nadal potrzebujesz więcej energii. Dodaj jedną bardziej kaloryczną przekąskę z białkiem i węglowodanami przed końcem dnia.",
    driftTitle: (delta: number) =>
      `Odchylenie z 7 dni: ${Math.abs(delta).toFixed(0)} kcal`,
    driftAuto:
      "Automatyczna adaptacja jest włączona, więc loguj regularnie i pozwól celowi reagować na trend.",
    driftManual:
      "Średnia tygodniowa odchyla się od celu. Warto skorygować kalorie albo dokładniej pilnować porcji.",
    weakDataTitle: "Danych nadal jest za mało",
    weakDataDetail: (loggedDays: number) =>
      `Tylko ${loggedDays} z ostatnich 7 dni ma wpisy żywieniowe. Przy bardziej regularnym śledzeniu rekomendacje będą znacznie trafniejsze.`,
    incompleteDayTitle: "Dzisiejszy dzień wygląda jeszcze niepełnie",
    incompleteDayDetail:
      "Masz dziś zapisanych tylko kilka posiłków. Uzupełnij brakujące wpisy, zanim zrobisz mocniejsze korekty kalorii.",
    weeklyBalancedTitle: "Bilans tygodnia wygląda stabilnie",
    weeklyBalancedDetail:
      "Spożycie trzyma się blisko celu, a białko jest w dobrym zakresie. Utrzymaj podobną strukturę także dziś.",
    todayBalancedTitle: "Dzisiejszy dzień wygląda dobrze",
    todayBalancedDetail:
      "Kalorie i makroskładniki wyglądają na razie stabilnie. Zachowaj podobną jakość i wielkość kolejnego posiłku.",
    personalFocusTitle: (friction: string) => `Osobisty kierunek: ${friction}`,
    personalFocusDetail: (motivation: string, hint: string) =>
      `Styl wsparcia: ${motivation}. ${hint}`,
    addAction: (quantity: number, unit: string, productName: string) =>
      `Dodaj ${quantity.toFixed(0)} ${unit === "piece" ? "szt." : unit === "ml" ? "ml" : "g"} ${productName}`,
    addRecipeAction: (title: string) => `Dodaj przepis: ${title}`,
    savingMeal: "Zapisujemy rekomendację w dzienniku...",
    confirmedMeal: "Rekomendacja została dodana do dziennika.",
    failedMeal: "Nie udało się zapisać rekomendacji.",
    retry: "Spróbuj ponownie",
  },
  en: {
    fridgeAction: "Recipes from my fridge",
    fridgeReason: "Some recipes use your saved ingredients and match your food preferences.",
    priority: "Priority",
    onTrack: "On track",
    insight: "Insight",
    todayFitTitle: "Today fits",
    todayFitDetail: (meal: string) =>
      `The day context points to the next slot: ${meal}. These recommendations use today, yesterday, and the weekly rhythm.`,
    recipePromptTitle: (calories: number) =>
      `Want a ~${calories.toFixed(0)} kcal recipe?`,
    recipePromptDetail: (title: string) =>
      `This recipe fits the current gap well: ${title}. You can add it straight to the diary.`,
    fallbackProteinFoods: "lean protein foods",
    fallbackFiberFoods: "vegetables and fruit",
    proteinGapTitle: (gap: number) => `Protein gap: ${gap.toFixed(0)} g`,
    proteinGapDetail: (foods: string) =>
      `Protein is still low today. Add one targeted meal or snack now. Best options for your preferences: ${foods}.`,
    fiberLowTitle: "Fiber is still low",
    fiberLowDetail: (foods: string) =>
      `Vegetables, fruit, and higher-fiber foods are still missing. Helpful options: ${foods}.`,
    cutCorrectionTitle: (surplus: number) =>
      `Cutting adjustment: +${surplus.toFixed(0)} kcal`,
    cutCorrectionDetail:
      "Make the next meal lighter: lean protein, vegetables, and no heavy extras.",
    bulkPushTitle: (remaining: number) =>
      `Bulking gap left: ${remaining.toFixed(0)} kcal`,
    bulkPushDetail:
      "You still need more energy today. Add one denser snack with protein and carbs before the day ends.",
    driftTitle: (delta: number) =>
      `7-day drift: ${Math.abs(delta).toFixed(0)} kcal`,
    driftAuto:
      "Automatic adaptation is on, so keep logging consistently and let the target respond to the trend.",
    driftManual:
      "Your weekly average is drifting from target. Adjust calories or tighten portion tracking.",
    weakDataTitle: "Data is still light",
    weakDataDetail: (loggedDays: number) =>
      `Only ${loggedDays} of the last 7 days have food logs. Recommendations get sharper with steadier tracking.`,
    incompleteDayTitle: "Today is still incomplete",
    incompleteDayDetail:
      "You only have a few meal logs today. Fill the missing slots before making stronger calorie corrections.",
    weeklyBalancedTitle: "The weekly balance looks stable",
    weeklyBalancedDetail:
      "Intake is staying close to target and protein is in a healthy range. Keep a similar structure today.",
    todayBalancedTitle: "Today looks balanced",
    todayBalancedDetail:
      "Calories and macros look steady so far. Keep similar quality and portion size in the next meal.",
    personalFocusTitle: (friction: string) => `Personal direction: ${friction}`,
    personalFocusDetail: (motivation: string, hint: string) =>
      `Support style: ${motivation}. ${hint}`,
    addAction: (quantity: number, unit: string, productName: string) =>
      `Add ${quantity.toFixed(0)} ${unit === "piece" ? "pc." : unit === "ml" ? "ml" : "g"} ${productName}`,
    addRecipeAction: (title: string) => `Add recipe: ${title}`,
    savingMeal: "Saving recommendation to your diary...",
    confirmedMeal: "Recommendation added to your diary.",
    failedMeal: "Could not save this recommendation.",
    retry: "Try again",
  },
} as const;

type RecommendationTone = "success" | "warning" | "info";
type RecommendationProductKind = "protein" | "fiber" | "dense";
type RecommendationCopy =
  (typeof recommendationCopy)[keyof typeof recommendationCopy];

interface RecommendationProductRequest {
  kind: RecommendationProductKind;
  query: string;
}

const getRecommendationCopy = (language: AppLanguage): RecommendationCopy => {
  switch (language) {
    case "uk":
      return recommendationCopy.uk;
    case "pl":
      return recommendationCopy.pl;
    case "en":
    default:
      return recommendationCopy.en;
  }
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const createEntryId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `smart-rec-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const getActionQuantity = (
  product: Product | undefined,
  targetAmount: number,
  fallback: number,
) => {
  if (!product) {
    return undefined;
  }

  const normalizedTargetAmount =
    Number.isFinite(targetAmount) && targetAmount > 0 ? targetAmount : fallback;

  if (product.unit === "piece") {
    return clamp(Math.ceil(normalizedTargetAmount), 1, 4);
  }

  return clamp(Math.ceil(normalizedTargetAmount / 10) * 10, 80, 240);
};

const getRecommendationProductRequests = (
  preferences: NutritionPreferences,
  goal: string,
): RecommendationProductRequest[] => {
  const proteinTerms =
    preferences.dietStyle === "vegan"
      ? ["tofu", "lentils", "chickpeas", "soy yogurt"]
      : preferences.dietStyle === "vegetarian"
        ? [GREEK_YOGURT_QUERY, "cottage cheese", "tofu", EGGS_QUERY]
        : preferences.dietStyle === "pescatarian"
          ? ["tuna", "salmon", GREEK_YOGURT_QUERY, EGGS_QUERY]
          : preferences.dietStyle === "low_carb"
            ? ["chicken breast", EGGS_QUERY, "tuna", "cottage cheese"]
            : ["chicken breast", GREEK_YOGURT_QUERY, EGGS_QUERY, "tuna"];
  const fiberTerms =
    preferences.dietStyle === "low_carb"
      ? ["broccoli", "avocado", "chia seeds", "berries"]
      : preferences.dietStyle === "gluten_free"
        ? ["beans", "apple", "broccoli", "chia seeds"]
        : ["oats", "beans", "apple", "broccoli"];
  const denseTerms =
    goal === "bulk" ? ["peanut butter", "nuts", "banana", "rice cooked"] : [];

  return [
    ...proteinTerms.map((query) => ({ kind: "protein" as const, query })),
    ...fiberTerms.map((query) => ({ kind: "fiber" as const, query })),
    ...denseTerms.map((query) => ({ kind: "dense" as const, query })),
  ];
};

const getProductIdentity = (product: Product) =>
  product.barcode?.replace(/\D/g, "") ||
  product.id ||
  product.name.trim().toLowerCase();

const groupRecommendationProducts = (
  requests: RecommendationProductRequest[],
  results: Product[][],
  preferences: NutritionPreferences,
) => {
  const groups: Record<RecommendationProductKind, Product[]> = {
    protein: [],
    fiber: [],
    dense: [],
  };
  const seen = new Set<string>();

  requests.forEach((request, index) => {
    const requestProducts =
      results.find((_, resultIndex) => resultIndex === index) ?? [];

    requestProducts.forEach((product) => {
      const identity = `${request.kind}-${getProductIdentity(product)}`;

      if (
        seen.has(identity) ||
        !productMatchesPreferences(product, preferences)
      ) {
        return;
      }

      seen.add(identity);
      groups[request.kind].push(product);
    });
  });

  return {
    protein: groups.protein
      .filter((product) => product.nutrients.protein >= 8)
      .sort((left, right) => right.nutrients.protein - left.nutrients.protein)
      .slice(0, 4),
    fiber: groups.fiber
      .filter((product) => product.nutrients.fiber >= 3)
      .sort((left, right) => right.nutrients.fiber - left.nutrients.fiber)
      .slice(0, 4),
    dense: groups.dense
      .sort(
        (left, right) =>
          right.nutrients.calories +
          right.nutrients.protein * 3 -
          (left.nutrients.calories + left.nutrients.protein * 3),
      )
      .slice(0, 4),
  };
};

export const SmartRecommendations = () => {
  const now = useCurrentDate();
  const dispatch = useDispatch<AppDispatch>();
  const user = useSelector((state: RootState) => state.auth.user);
  const meal = useSelector((state: RootState) => state.meal);
  const profile = useSelector((state: RootState) => state.profile);
  const water = useSelector((state: RootState) => state.water);
  const fridgeItems = useSelector((state: RootState) => state.fridge.items);
  const items = useSelector(selectMealItems);
  const { appLanguage, t } = useLanguage();
  const copy = getRecommendationCopy(appLanguage);
  const {
    notice: mealActionNotice,
    runMealAction,
    retryMealAction,
    clearFeedback,
    isSavingAction,
  } = useMealActionFeedback({
    saving: {
      add: copy.savingMeal,
      edit: copy.savingMeal,
      delete: copy.savingMeal,
      repeat: copy.savingMeal,
      saveTemplate: copy.savingMeal,
      applyTemplate: copy.savingMeal,
      saveProduct: copy.savingMeal,
    },
    confirmed: {
      add: copy.confirmedMeal,
      edit: copy.confirmedMeal,
      delete: copy.confirmedMeal,
      repeat: copy.confirmedMeal,
      saveTemplate: copy.confirmedMeal,
      applyTemplate: copy.confirmedMeal,
      saveProduct: copy.confirmedMeal,
    },
    failed: {
      add: copy.failedMeal,
      edit: copy.failedMeal,
      delete: copy.failedMeal,
      repeat: copy.failedMeal,
      saveTemplate: copy.failedMeal,
      applyTemplate: copy.failedMeal,
      saveProduct: copy.failedMeal,
    },
    retry: copy.retry,
  });
  const macroTargets = useMemo(
    () =>
      calculateMacroTargets({
        calories: profile.dailyCalories,
        weight: user?.weight ?? 0,
        goal: profile.goal,
        dietStyle: profile.dietStyle,
      }),
    [profile.dailyCalories, profile.dietStyle, profile.goal, user?.weight],
  );
  const dailyContext = useMemo(
    () =>
      buildDailyContext({
        items,
        dailyCalories: profile.dailyCalories,
        macroTargets,
        waterConsumedMl: water.consumedMl,
        waterLastLoggedOn: water.lastLoggedOn,
        waterTargetMl: water.dailyWaterGoal,
        waterHistory: water.history,
        now,
      }),
    [
      items,
      macroTargets,
      profile.dailyCalories,
      water.consumedMl,
      water.lastLoggedOn,
      water.dailyWaterGoal,
      water.history,
      now,
    ],
  );
  const todayKey = getLocalDateKey(now);
  const todayTotals = dailyContext.today;
  const personalization = buildAssistantPersonalizationPlan(profile.assistant.onboarding, appLanguage, { context: dailyContext, now });
  const nextStep = personalization.nextStep;
  useEffect(() => { trackRuntimeEvent("feature_opened", { feature: "recommendations" }); }, []);
  const saveRecommendation = async (kind: "recipe" | "product", action: () => Promise<unknown>) => {
    trackRuntimeEvent("recommendation_selected", { surface: "recommendations", actionId: kind });
    try {
      const confirmed = await action();
      trackRuntimeEvent("recommendation_result", { surface: "recommendations", actionId: kind, outcome: "confirmed" });
      return confirmed;
    } catch (error) {
      trackRuntimeEvent("recommendation_result", { surface: "recommendations", actionId: kind, outcome: "failed" });
      throw error;
    }
  };
  const preferences = useMemo(
    () => ({
      dietStyle: profile.dietStyle,
      allergies: profile.allergies,
      excludedIngredients: profile.excludedIngredients,
      adaptiveMode: profile.adaptiveMode,
    }),
    [
      profile.adaptiveMode,
      profile.allergies,
      profile.dietStyle,
      profile.excludedIngredients,
    ],
  );
  const fridgeSuggestions = useMemo(
    () => getFridgeRecipeSuggestions(fridgeItems, dailyContext.suggestedMealType, preferences, appLanguage),
    [fridgeItems, dailyContext.suggestedMealType, preferences, appLanguage],
  );
  const useFridgeRecipe = nextStep?.id === "recipe" && fridgeSuggestions.length > 0;
  const nextStepHref = useFridgeRecipe
    ? `/recipes?section=fridge&mealType=${dailyContext.suggestedMealType}`
    : nextStep?.href ?? "/recipes?section=recipes";
  const recommendationProductRequests = useMemo(
    () => getRecommendationProductRequests(preferences, profile.goal),
    [preferences, profile.goal],
  );
  const [lookupOwner] = useState(captureRemoteStateOwner);
  const recommendationProductQueries = useQueries({
    queries: recommendationProductRequests.map((request) => ({
      queryKey: ["smart-recommendation-products", lookupOwner.ownerUserId, lookupOwner.epoch, request.kind, request.query],
      queryFn: () => searchProducts(request.query, lookupOwner),
      enabled: Boolean(user && lookupOwner.ownerUserId) && lookupOwner.isCurrent(),
      staleTime: 10 * 60 * 1000,
      gcTime: 30 * 60 * 1000,
    })),
  });
  const recommendationProducts = groupRecommendationProducts(
    recommendationProductRequests,
    recommendationProductQueries.map((query) => query.data ?? []),
    preferences,
  );
  const proteinProducts = recommendationProducts.protein;
  const fiberProducts = recommendationProducts.fiber;
  const denseSnackProducts = recommendationProducts.dense;

  const recommendations = useMemo(() => {
    if (!user) return [];

    const proteinTarget = macroTargets.protein;
    const fiberTarget = 25;
    const dailyCalories = profile.dailyCalories;
    const weekKeys = Array.from({ length: 7 }, (_, index) =>
      getLocalDateKey(addDays(now, -index)),
    );
    const weekCalories = dailyContext.week.averageCalories;
    const preferredProteinProducts = proteinProducts;
    const proteinFoods = preferredProteinProducts
      .map((product) => getProductDisplayName(product, appLanguage))
      .join(", ");
    const fiberFoods = fiberProducts
      .slice(0, 3)
      .map((product) => getProductDisplayName(product, appLanguage))
      .join(", ");
    const todayEntries = items.filter(
      (item) => getLocalDateKey(item.eatenAt) === todayKey,
    );
    const loggedDays = weekKeys.filter((dayKey) =>
      items.some((item) => getLocalDateKey(item.eatenAt) === dayKey),
    ).length;
    const next: Array<{
      priority: number;
      tone: RecommendationTone;
      title: string;
      detail: string;
      actionLabel?: string;
      actionProduct?: Product;
      actionQuantity?: number;
      actionRecipe?: (typeof recipes)[number];
    }> = [];
    const canSuggestAddition = todayEntries.length >= 2 && dailyContext.primaryFocus !== "calories_high";
    if (canSuggestAddition && todayTotals.protein < proteinTarget * 0.75) {
      const gap = Math.max(proteinTarget - todayTotals.protein, 0);
      const primaryProteinProduct = preferredProteinProducts[0];
      const actionQuantity = getActionQuantity(
        primaryProteinProduct,
        primaryProteinProduct
          ? (gap / Math.max(primaryProteinProduct.nutrients.protein, 1)) * 100
          : 0,
        150,
      );

      next.push({
        priority: 100,
        tone: "warning",
        title: copy.proteinGapTitle(gap),
        detail: copy.proteinGapDetail(
          proteinFoods || copy.fallbackProteinFoods,
        ),
        actionLabel:
          primaryProteinProduct && actionQuantity
            ? copy.addAction(
                actionQuantity,
                primaryProteinProduct.unit,
                getProductDisplayName(primaryProteinProduct, appLanguage),
              )
            : undefined,
        actionProduct: primaryProteinProduct,
        actionQuantity,
      });
    }

    if (canSuggestAddition && todayTotals.fiber < fiberTarget * 0.7) {
      const fiberProduct = fiberProducts[0];
      const actionQuantity = getActionQuantity(
        fiberProduct,
        fiberProduct
          ? (Math.max(fiberTarget - todayTotals.fiber, 0) /
              Math.max(fiberProduct.nutrients.fiber, 1)) *
              100
          : 0,
        150,
      );

      next.push({
        priority: 82,
        tone: "info",
        title: copy.fiberLowTitle,
        detail: copy.fiberLowDetail(fiberFoods || copy.fallbackFiberFoods),
        actionLabel:
          fiberProduct && actionQuantity
            ? copy.addAction(
                actionQuantity,
                fiberProduct.unit,
                getProductDisplayName(fiberProduct, appLanguage),
              )
            : undefined,
        actionProduct: fiberProduct,
        actionQuantity,
      });
    }

    const recipeTargetCalories =
      dailyContext.gaps.calories > 250
        ? clamp(dailyContext.gaps.calories, 320, 650)
        : 400;
    const recipeCandidate = recipes
      .filter((recipe) => recipeMatchesPreferences(recipe, preferences))
      .filter(
        (recipe) =>
          dailyContext.primaryFocus !== "calories_high" &&
          recipe.calories <= recipeTargetCalories + 140,
      )
      .sort(
        (left, right) =>
          Math.abs(left.calories - recipeTargetCalories) -
          Math.abs(right.calories - recipeTargetCalories),
      )[0];

    if (canSuggestAddition && recipeCandidate && dailyContext.gaps.calories >= 250) {
      const recipeTitle = getRecipeDisplayText(recipeCandidate, appLanguage).title;
      next.push({
        priority: nextStep?.id === "recipe" ? 105 : 88,
        tone: "info",
        title: copy.recipePromptTitle(recipeCandidate.calories),
        detail: copy.recipePromptDetail(recipeTitle),
        actionLabel: copy.addRecipeAction(recipeTitle),
        actionRecipe: recipeCandidate,
      });
    }

    if (canSuggestAddition && profile.goal === "bulk" && todayTotals.calories < dailyCalories - 250) {
      const denseSnack = denseSnackProducts[0];
      const actionQuantity = getActionQuantity(
        denseSnack,
        denseSnack
          ? (Math.max(dailyCalories - todayTotals.calories, 0) /
              Math.max(denseSnack.nutrients.calories, 1)) *
              100
          : 0,
        120,
      );

      next.push({
        priority: 95,
        tone: "warning",
        title: copy.bulkPushTitle(dailyCalories - todayTotals.calories),
        detail: copy.bulkPushDetail,
        actionLabel:
          denseSnack && actionQuantity
            ? copy.addAction(actionQuantity, denseSnack.unit, getProductDisplayName(denseSnack, appLanguage))
            : undefined,
        actionProduct: denseSnack,
        actionQuantity,
      });
    }

    if (loggedDays >= 4 && Math.abs(weekCalories - dailyCalories) > 180) {
      next.push({
        priority: 70,
        tone: "info",
        title: copy.driftTitle(weekCalories - dailyCalories),
        detail:
          profile.adaptiveMode === "automatic"
            ? copy.driftAuto
            : copy.driftManual,
      });
    }

    if (loggedDays < 4) {
      next.push({
        priority: 85,
        tone: "warning",
        title: copy.weakDataTitle,
        detail: copy.weakDataDetail(loggedDays),
      });
    }

    if (todayEntries.length <= 1) {
      next.push({
        priority: 75,
        tone: "info",
        title: copy.incompleteDayTitle,
        detail: copy.incompleteDayDetail,
      });
    }

    if (
      profile.goal === "maintain" &&
      loggedDays >= 4 &&
      Math.abs(weekCalories - dailyCalories) <= 120 &&
      todayTotals.protein >= proteinTarget * 0.8
    ) {
      next.push({
        priority: 20,
        tone: "success",
        title: copy.weeklyBalancedTitle,
        detail: copy.weeklyBalancedDetail,
      });
    }

    if (next.length === 0) {
      next.push({
        priority: 10,
        tone: "success",
        title: copy.todayBalancedTitle,
        detail: copy.todayBalancedDetail,
      });
    }

    return next
      .sort((left, right) => right.priority - left.priority)
      .slice(0, 4);
  }, [
    appLanguage,
    copy,
    dailyContext,
    denseSnackProducts,
    fiberProducts,
    items,
    macroTargets.protein,
    preferences,
    profile.adaptiveMode,
    profile.dailyCalories,
    profile.goal,
    proteinProducts,
    todayKey,
    now,
    todayTotals.calories,
    todayTotals.fiber,
    todayTotals.protein,
    nextStep?.id,
    user,
  ]);

  if (!lookupOwner.isCurrent()) return null;

  return (
    <Box
      sx={{
        p: { xs: 1.4, md: 3 },
      }}
    >
      <Stack spacing={{ xs: 1.1, md: 1.4 }}>
        <Typography component="h2" variant="h6" sx={{ fontWeight: 800 }}>
          {t("recommendations.title")}
        </Typography>
        {nextStep && <Stack spacing={1} data-recommendation-next-step={nextStep.id} sx={{ pb: 1.5, borderBottom: "1px solid var(--sn-border-soft)" }}>
          <Typography variant="body2" color="text.secondary">{useFridgeRecipe ? copy.fridgeReason : nextStep.reason} {personalization.actionHint}</Typography>
          <Stack direction="row" gap={1} flexWrap="wrap">
            <Button component={Link} to={nextStepHref} data-recommendation-fridge={useFridgeRecipe || undefined} variant="contained" endIcon={<ArrowUpRight size={16} />} sx={{ maxWidth: "100%", whiteSpace: "normal" }}
              onClick={() => trackRuntimeEvent("recommendation_selected", { surface: "recommendations", actionId: useFridgeRecipe ? "fridge" : nextStep.id })}>{useFridgeRecipe ? copy.fridgeAction : nextStep.label}</Button>
            <Button component={Link} to={nextStep.learningHref} startIcon={<BookOpen size={16} />}
              onClick={() => trackRuntimeEvent("recommendation_selected", { surface: "recommendations", actionId: "learning" })}>
              {appLanguage === "pl" ? "Dlaczego ten krok?" : appLanguage === "en" ? "Why this step?" : "Чому цей крок?"}
            </Button>
          </Stack>
        </Stack>}
        {mealActionNotice ? (
          <Alert
            severity={mealActionNotice.severity}
            onClose={clearFeedback}
            action={
              mealActionNotice.retryable ? (
                <Button
                  color="inherit"
                  size="small"
                  onClick={() => void retryMealAction()}
                >
                  {copy.retry}
                </Button>
              ) : undefined
            }
          >
            {mealActionNotice.text}
          </Alert>
        ) : null}
        {recommendations.length === 0 ? (
          <Typography color="text.secondary">
            {t("recommendations.empty")}
          </Typography>
        ) : (
          <Box
            data-smart-recommendations-mobile-rail="true"
            sx={MOBILE_RECOMMENDATION_RAIL}
          >
            <Stack direction={{ xs: "row", md: "column" }} spacing={1}>
              {recommendations.map((recommendation) => (
                <Paper
                  className="sn-premium-panel"
                  key={`${recommendation.title}-${recommendation.detail}`}
                  variant="outlined"
                  sx={{
                    p: { xs: 1.25, md: 1.6 },
                    minWidth: { xs: 270, md: 0 },
                    borderRadius: 1,
                    scrollSnapAlign: { xs: "start", md: "none" },
                    borderColor:
                      recommendation.tone === "warning"
                        ? "rgba(245, 158, 11, 0.35)"
                        : recommendation.tone === "success"
                          ? "rgba(34, 197, 94, 0.3)"
                          : "rgba(15, 23, 42, 0.08)",
                  }}
                >
                  <Stack spacing={0.8}>
                    <Stack
                      direction="row"
                      spacing={1}
                      alignItems="center"
                      useFlexGap
                      flexWrap="wrap"
                    >
                      <Typography
                        sx={{ fontWeight: 800, overflowWrap: "anywhere" }}
                      >
                        {recommendation.title}
                      </Typography>
                      <Chip
                        size="small"
                        label={
                          recommendation.tone === "warning"
                            ? copy.priority
                            : recommendation.tone === "success"
                              ? copy.onTrack
                              : copy.insight
                        }
                        color={
                          recommendation.tone === "warning"
                            ? "warning"
                            : recommendation.tone === "success"
                              ? "success"
                              : "default"
                        }
                      />
                    </Stack>
                    <Typography
                      color="text.secondary"
                      variant="body2"
                    >
                      {recommendation.detail}
                    </Typography>
                    {recommendation.actionLabel &&
                      (recommendation.actionRecipe ||
                        (recommendation.actionProduct &&
                          recommendation.actionQuantity)) && (
                        <Button
                          variant="outlined"
                          size="small"
                          sx={{
                            alignSelf: "flex-start",
                            textTransform: "none",
                            fontWeight: 700,
                          }}
                          disabled={isSavingAction(
                            recommendation.actionRecipe
                              ? `recommendation-recipe-${recommendation.actionRecipe.id}`
                              : `recommendation-product-${recommendation.actionProduct?.id ?? recommendation.title}`,
                          )}
                          onClick={() => {
                            if (recommendation.actionRecipe) {
                              const eatenAt = createRecommendationTimestamp();
                              const entries: MealEntry[] =
                                recommendation.actionRecipe.ingredients.map(
                                  (ingredient) => ({
                                    id: createEntryId(),
                                    product: ingredient.product,
                                    quantity: ingredient.quantity,
                                    mealType:
                                      recommendation.actionRecipe!.mealType,
                                    eatenAt,
                                    origin: "recipe",
                                  }),
                                );

                              void runMealAction({
                                actionId: `recommendation-recipe-${recommendation.actionRecipe.id}`,
                                kind: "add",
                                action: () =>
                                  saveRecommendation("recipe", () => addMealEntriesToCloud(
                                    dispatch,
                                    meal,
                                    entries,
                                  )),
                              });
                              return;
                            }

                            const entry: MealEntry = {
                              id: createEntryId(),
                              product: recommendation.actionProduct!,
                              quantity: recommendation.actionQuantity!,
                              mealType: dailyContext.suggestedMealType,
                              eatenAt: createRecommendationTimestamp(),
                              origin: "manual",
                            };

                            void runMealAction({
                              actionId: `recommendation-product-${recommendation.actionProduct!.id}`,
                              kind: "add",
                              action: () =>
                                saveRecommendation("product", () => addMealEntriesToCloud(dispatch, meal, [entry])),
                            });
                          }}
                        >
                          {recommendation.actionLabel}
                        </Button>
                      )}
                  </Stack>
                </Paper>
              ))}
            </Stack>
          </Box>
        )}
      </Stack>
    </Box>
  );
};
