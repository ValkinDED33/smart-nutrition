import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { RootState } from "@app/store";
import type { MealType } from "@domain/meal/types";
import { useLanguage } from "@shared/language";
import { getDaysSince } from "@domain/profile/bodyMetrics";
import { generateNutritionCoachAnalysis } from "@domain/meal/nutritionCoach";
import type { NutritionCoachInsightCode } from "@domain/meal/nutritionCoach";
import { syncWaterDay } from "@features/water/waterSlice";
import { buildAssistantPersonalizationPlan } from "@core/assistant/personalizationPlan";
import { getAssistantDisplayName } from "@features/assistant/assistantDisplayName";
import type { AppLanguage } from "@shared/types/i18n";
import type { Goal } from "@domain/user/types";
import { getLocalDateKey } from "@shared/lib/date";
import { calculateMealTotalNutrients } from "@features/meal/mealSlice";
import { deliverHabitNotification, isHabitReminderDue, type HabitNotification } from "./habitReminderPolicy";
import {
  getSafeNotificationPermission,
} from "@shared/lib/notifications";

const isSameLocalDay = (value: string, currentDate: Date) => {
  const parsed = new Date(value);

  return (
    parsed.getFullYear() === currentDate.getFullYear() &&
    parsed.getMonth() === currentDate.getMonth() &&
    parsed.getDate() === currentDate.getDate()
  );
};

const mealNotificationCopy = {
  uk: {
    breakfast: {
      title: "Нагадування про сніданок",
      body: "Сніданок ще не зафіксований. Додайте його, поки деталі свіжі в пам'яті.",
    },
    lunch: {
      title: "Нагадування про обід",
      body: "Обід ще не в щоденнику. Швидкий запис зараз збереже точність дня.",
    },
    dinner: {
      title: "Нагадування про вечерю",
      body: "Вечеря ще не записана. Додайте її до завершення дня.",
    },
    snack: {
      title: "Нагадування про перекус",
      body: "Для перекусу настав час нагадування. Додайте його або скоригуйте план, якщо пропустили.",
    },
  },
  pl: {
    breakfast: {
      title: "Przypomnienie o śniadaniu",
      body: "Śniadanie nie jest jeszcze zapisane. Dodaj je, póki szczegóły są świeże.",
    },
    lunch: {
      title: "Przypomnienie o obiedzie",
      body: "Obiad nie trafił jeszcze do dziennika. Szybki wpis teraz utrzyma dokładność dnia.",
    },
    dinner: {
      title: "Przypomnienie o kolacji",
      body: "Kolacja nie jest jeszcze zapisana. Dodaj ją przed końcem dnia.",
    },
    snack: {
      title: "Przypomnienie o przekąsce",
      body: "Nadszedł czas przypomnienia o przekąsce. Dodaj ją albo popraw plan, jeśli ją pomijasz.",
    },
  },
  en: {
    breakfast: {
      title: "Breakfast check-in",
      body: "Breakfast has not been logged yet. Add it while the details are still fresh.",
    },
    lunch: {
      title: "Lunch reminder",
      body: "Lunch is not in the diary yet. A quick entry now keeps the day accurate.",
    },
    dinner: {
      title: "Dinner reminder",
      body: "Dinner has not been logged yet. Add it before the day ends.",
    },
    snack: {
      title: "Snack reminder",
      body: "It is time for the snack reminder. Add it or adjust the plan if you skipped it.",
    },
  },
} as const satisfies Record<
  AppLanguage,
  Record<MealType, { title: string; body: string }>
>;

type MealNotificationCopy = (typeof mealNotificationCopy)[keyof typeof mealNotificationCopy];

const getMealNotificationCopy = (language: AppLanguage): MealNotificationCopy => {
  switch (language) {
    case "pl":
      return mealNotificationCopy.pl;
    case "en":
      return mealNotificationCopy.en;
    case "uk":
    default:
      return mealNotificationCopy.uk;
  }
};

const getMealReminderCopy = (
  copy: MealNotificationCopy,
  mealType: MealType
) => {
  switch (mealType) {
    case "breakfast":
      return copy.breakfast;
    case "dinner":
      return copy.dinner;
    case "snack":
      return copy.snack;
    case "lunch":
    default:
      return copy.lunch;
  }
};

const getMealReminderTime = (
  reminderTimes: Record<MealType, string>,
  mealType: MealType
) => {
  switch (mealType) {
    case "breakfast":
      return reminderTimes.breakfast;
    case "dinner":
      return reminderTimes.dinner;
    case "snack":
      return reminderTimes.snack;
    case "lunch":
    default:
      return reminderTimes.lunch;
  }
};

const coachNotificationCopy = {
  uk: {
    title: (name: string) => `${name}: вечірній розбір`,
    logging_low: (daysLogged: number) =>
      `Зафіксовано лише ${daysLogged} із 7 останніх днів. Додайте пропущені записи, поки день не завершився.`,
    protein_low: (averageProtein: number, proteinTarget: number) =>
      `Білок просідає: у середньому ${averageProtein.toFixed(0)} г при цілі ${proteinTarget.toFixed(0)} г. Додайте ще один білковий прийом.`,
    water_low: (averageWater: number, waterTarget: number) =>
      `Вода просідає: у середньому ${averageWater.toFixed(0)} мл при цілі ${waterTarget.toFixed(0)} мл. Закрийте одну порцію зараз.`,
    breakfast_skipped: (skippedDays: number) =>
      `Сніданок пропущено ${skippedDays} раз(и) у днях із логами. Підготуйте простий перший прийом на завтра.`,
    fiber_low: (averageFiber: number) =>
      `Клітковина все ще низька: у середньому ${averageFiber.toFixed(0)} г. Додайте овочі, фрукти або бобові.`,
    calories_high: (averageCalories: number, calorieTarget: number) =>
      `Середні калорії ${averageCalories.toFixed(0)} ккал при цілі ${calorieTarget.toFixed(0)}. Зменште найважчий прийом їжі.`,
    calories_low: (averageCalories: number, calorieTarget: number) =>
      `Середні калорії ${averageCalories.toFixed(0)} ккал при цілі ${calorieTarget.toFixed(0)}. Перевірте, чи не пропускаєте прийоми їжі.`,
    meal_pattern: (averageMeals: number) =>
      `Ритм харчування нерівний: лише ${averageMeals.toFixed(1)} повноцінних слотів їжі на день. Вирівняйте базові прийоми.`,
    weight_trend: (weightChange: number) =>
      `Тренд ваги ${weightChange.toFixed(1)} кг не збігається з метою. Перевірте ціль калорій на найближчий тиждень.`,
    caloriesLowTitle: "Сьогодні калорій ще замало",
    caloriesLowBody:
      "Ви помітно нижче денної цілі. Перевірте, чи не лишився пропущений прийом їжі.",
    caloriesHighTitle: "Сьогодні калорії вже вище цілі",
    caloriesHighBody:
      "Ви вже вище денної цілі. Перегляньте решту прийомів перед тим, як додавати ще щось.",
  },
  pl: {
    title: (name: string) => `${name}: wieczorny przegląd`,
    logging_low: (daysLogged: number) =>
      `Zapisane są tylko ${daysLogged} z ostatnich 7 dni. Uzupełnij brakujące wpisy, zanim dzień się skończy.`,
    protein_low: (averageProtein: number, proteinTarget: number) =>
      `Białko jest za nisko: średnio ${averageProtein.toFixed(0)} g przy celu ${proteinTarget.toFixed(0)} g. Dodaj jeszcze jeden białkowy posiłek.`,
    water_low: (averageWater: number, waterTarget: number) =>
      `Woda jest za nisko: średnio ${averageWater.toFixed(0)} ml przy celu ${waterTarget.toFixed(0)} ml. Zamknij jedną porcję teraz.`,
    breakfast_skipped: (skippedDays: number) =>
      `Śniadanie wypadło ${skippedDays} razy w dniach z logami. Przygotuj prosty pierwszy posiłek na jutro.`,
    fiber_low: (averageFiber: number) =>
      `Błonnik nadal jest niski: średnio ${averageFiber.toFixed(0)} g. Dodaj warzywa, owoce albo strączki.`,
    calories_high: (averageCalories: number, calorieTarget: number) =>
      `Średnie kalorie ${averageCalories.toFixed(0)} kcal przy celu ${calorieTarget.toFixed(0)}. Odetnij najcięższy posiłek dnia.`,
    calories_low: (averageCalories: number, calorieTarget: number) =>
      `Średnie kalorie ${averageCalories.toFixed(0)} kcal przy celu ${calorieTarget.toFixed(0)}. Sprawdź, czy nie pomijasz posiłków.`,
    meal_pattern: (averageMeals: number) =>
      `Rytm jedzenia jest nierówny: tylko ${averageMeals.toFixed(1)} pełnych slotów posiłków dziennie. Ustabilizuj bazowe posiłki.`,
    weight_trend: (weightChange: number) =>
      `Trend masy ${weightChange.toFixed(1)} kg nie wspiera celu. Sprawdź target kalorii na kolejny tydzień.`,
    caloriesLowTitle: "Kalorie są dziś jeszcze za nisko",
    caloriesLowBody:
      "Jesteś wyraźnie poniżej dziennego celu. Sprawdź, czy nie brakuje któregoś posiłku.",
    caloriesHighTitle: "Kalorie są dziś już ponad celem",
    caloriesHighBody:
      "Jesteś już ponad dziennym celem. Przejrzyj pozostałe posiłki, zanim dodasz kolejne.",
  },
  en: {
    title: (name: string) => `${name}: evening review`,
    logging_low: (daysLogged: number) =>
      `Only ${daysLogged} of the last 7 days are logged. Add missing entries before the day ends.`,
    protein_low: (averageProtein: number, proteinTarget: number) =>
      `Protein is low: ${averageProtein.toFixed(0)} g on average against a ${proteinTarget.toFixed(0)} g target. Add one more protein meal.`,
    water_low: (averageWater: number, waterTarget: number) =>
      `Water is low: ${averageWater.toFixed(0)} ml on average against a ${waterTarget.toFixed(0)} ml target. Close one serving now.`,
    breakfast_skipped: (skippedDays: number) =>
      `Breakfast was skipped ${skippedDays} time(s) on logged days. Prepare a simple first meal for tomorrow.`,
    fiber_low: (averageFiber: number) =>
      `Fiber is still low: ${averageFiber.toFixed(0)} g on average. Add vegetables, fruit, or legumes.`,
    calories_high: (averageCalories: number, calorieTarget: number) =>
      `Average calories are ${averageCalories.toFixed(0)} kcal against a ${calorieTarget.toFixed(0)} kcal target. Reduce the heaviest meal.`,
    calories_low: (averageCalories: number, calorieTarget: number) =>
      `Average calories are ${averageCalories.toFixed(0)} kcal against a ${calorieTarget.toFixed(0)} kcal target. Check whether you are skipping meals.`,
    meal_pattern: (averageMeals: number) =>
      `Meal rhythm is uneven: only ${averageMeals.toFixed(1)} full meal slots per day. Stabilize the core meals.`,
    weight_trend: (weightChange: number) =>
      `Weight trend ${weightChange.toFixed(1)} kg does not match the goal. Review your calorie target for the next week.`,
    caloriesLowTitle: "Calories are still low today",
    caloriesLowBody:
      "You are clearly below the daily target. Check whether a meal is missing.",
    caloriesHighTitle: "Calories are already above target today",
    caloriesHighBody:
      "You are already above the daily target. Review the remaining meals before adding more.",
  },
} as const;

type CoachNotificationCopy = (typeof coachNotificationCopy)[keyof typeof coachNotificationCopy];

const getCoachNotificationCopy = (language: AppLanguage): CoachNotificationCopy => {
  switch (language) {
    case "pl":
      return coachNotificationCopy.pl;
    case "en":
      return coachNotificationCopy.en;
    case "uk":
    default:
      return coachNotificationCopy.uk;
  }
};

const wellbeingNotificationCopy = {
  uk: {
    dailyTitle: (name: string) => `${name}: план на день`,
    dailyBody: "Один точний запис, одна порція води і один білковий прийом вже роблять день керованим.",
    waterTitle: "Вода сьогодні нижче норми",
    waterBody: "Ви випили менше плану. Додайте ще води, щоб наблизитися до цілі.",
    checkInTitle: "Пора оновити вагу і заміри",
    checkInBody: "Щотижневе оновлення вже на часі. Оновіть вагу, талію або інші об’єми.",
    goal: {
      cut: "Пам'ятайте про ціль зниження ваги без різких компенсацій.",
      maintain: "Пам'ятайте про ціль стабільного ритму без зайвих гойдалок.",
      bulk: "Пам'ятайте про ціль набору: енергія й білок мають бути регулярними.",
    },
    progress: (ratio: number) =>
      `Зараз день закрито приблизно на ${Math.round(ratio * 100)}% від калорійної цілі.`,
  },
  pl: {
    dailyTitle: (name: string) => `${name}: plan na dziś`,
    dailyBody: "Jeden dokładny wpis, jedna porcja wody i jeden białkowy posiłek już porządkują dzień.",
    waterTitle: "Woda jest dziś poniżej normy",
    waterBody: "Wypito mniej niż plan. Dodaj jeszcze trochę wody, aby zbliżyć się do celu.",
    checkInTitle: "Czas odświeżyć wagę i pomiary",
    checkInBody: "Cotygodniowa aktualizacja jest już na czasie. Zapisz wagę i obwody.",
    goal: {
      cut: "Pamiętaj o celu redukcji bez ostrych kompensacji.",
      maintain: "Pamiętaj o celu stabilnego rytmu bez dużych wahań.",
      bulk: "Pamiętaj o celu budowy: energia i białko muszą być regularne.",
    },
    progress: (ratio: number) =>
      `Dzień jest teraz domknięty mniej więcej w ${Math.round(ratio * 100)}% celu kalorii.`,
  },
  en: {
    dailyTitle: (name: string) => `${name}: plan for today`,
    dailyBody: "One accurate entry, one water serving, and one protein meal already make the day manageable.",
    waterTitle: "Water is below target today",
    waterBody: "You have drunk less than planned. Add more water to move closer to the goal.",
    checkInTitle: "Time to update weight and measurements",
    checkInBody: "Weekly check-in is due. Update weight, waist, or other measurements.",
    goal: {
      cut: "Remember the fat-loss goal without harsh compensation.",
      maintain: "Remember the stable rhythm goal without unnecessary swings.",
      bulk: "Remember the muscle-gain goal: energy and protein need to be regular.",
    },
    progress: (ratio: number) =>
      `The day is now about ${Math.round(ratio * 100)}% of the calorie target.`,
  },
} as const;

type WellbeingNotificationCopy =
  (typeof wellbeingNotificationCopy)[keyof typeof wellbeingNotificationCopy];

const getWellbeingNotificationCopy = (
  language: AppLanguage
): WellbeingNotificationCopy => {
  switch (language) {
    case "pl":
      return wellbeingNotificationCopy.pl;
    case "en":
      return wellbeingNotificationCopy.en;
    case "uk":
    default:
      return wellbeingNotificationCopy.uk;
  }
};

const getGoalNotificationLine = (
  copy: WellbeingNotificationCopy,
  goal: Goal
) => {
  switch (goal) {
    case "cut":
      return copy.goal.cut;
    case "bulk":
      return copy.goal.bulk;
    case "maintain":
    default:
      return copy.goal.maintain;
  }
};

const getCoachInsightBody = ({
  code,
  analysis,
  copy,
}: {
  code: NutritionCoachInsightCode;
  analysis: ReturnType<typeof generateNutritionCoachAnalysis>;
  copy: CoachNotificationCopy;
}) => {
  switch (code) {
    case "logging_low":
      return copy.logging_low(analysis.daysLogged);
    case "protein_low":
      return copy.protein_low(analysis.averageProtein, analysis.proteinTarget);
    case "water_low":
      return copy.water_low(analysis.averageWater, analysis.waterTarget);
    case "breakfast_skipped":
      return copy.breakfast_skipped(analysis.breakfastSkippedDays);
    case "fiber_low":
      return copy.fiber_low(analysis.averageFiber);
    case "calories_high":
      return copy.calories_high(analysis.averageCalories, analysis.calorieTarget);
    case "calories_low":
      return copy.calories_low(analysis.averageCalories, analysis.calorieTarget);
    case "meal_pattern":
      return copy.meal_pattern(analysis.averageMeals);
    case "weight_trend":
      return copy.weight_trend(analysis.weightChange);
    case "on_track":
    default:
      return null;
  }
};

const withPersonalNotificationContext = (
  body: string,
  {
    actionHint,
    recommendationHint,
    goalLine,
    progressLine,
  }: {
    actionHint: string;
    recommendationHint?: string;
    goalLine: string;
    progressLine: string;
  }
) => [body, actionHint, recommendationHint, goalLine, progressLine]
  .filter((line): line is string => Boolean(line))
  .join(" ");

const HabitReminderAgent = () => {
  const dispatch = useDispatch();
  const user = useSelector((state: RootState) => state.auth.user);
  const items = useSelector((state: RootState) => state.meal.items);
  const {
    dailyCalories,
    goal,
    dietStyle,
    notificationsEnabled,
    mealRemindersEnabled,
    calorieAlertsEnabled,
    reminderTimes,
    weightHistory,
    weeklyCheckIn,
    assistant,
    womenHealth,
  } = useSelector((state: RootState) => state.profile);
  const water = useSelector((state: RootState) => state.water);
  const { appLanguage } = useLanguage();

  useEffect(() => {
    const synchronizeDay = () => {
      if (water.lastLoggedOn !== getLocalDateKey(new Date())) dispatch(syncWaterDay());
    };
    synchronizeDay();
    const interval = window.setInterval(synchronizeDay, 60_000);
    document.addEventListener("visibilitychange", synchronizeDay);
    return () => { window.clearInterval(interval); document.removeEventListener("visibilitychange", synchronizeDay); };
  }, [dispatch, water.lastLoggedOn]);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !user ||
      !notificationsEnabled ||
      getSafeNotificationPermission() !== "granted"
    ) {
      return;
    }

    let active = true;
    const tick = () => {
      if (!active || document.visibilityState === "hidden" || navigator.onLine === false) return;
      const now = new Date();
      const todayKey = getLocalDateKey(now);
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      const todayItems = items.filter((item) => isSameLocalDay(item.eatenAt, now));
      const totalCalories = calculateMealTotalNutrients(todayItems).calories;
      const candidates: HabitNotification[] = [];
      const maybeSendNotification = (key: string, title: string, body: string, href: string, priority: number) => {
        candidates.push({ key, title, body, href, priority });
      };
      const localizedMealCopy = getMealNotificationCopy(appLanguage);
      const coachCopy = getCoachNotificationCopy(appLanguage);
      const wellbeingCopy = getWellbeingNotificationCopy(appLanguage);
      const assistantDisplayName = getAssistantDisplayName(assistant.name, appLanguage);
      const personalization = buildAssistantPersonalizationPlan(
        assistant.onboarding,
        appLanguage
      );
      const calorieRatio =
        dailyCalories > 0 ? Math.max(totalCalories / dailyCalories, 0) : 0;
      const personalContext = {
        actionHint: personalization.actionHint,
        recommendationHint: personalization.recommendationHint,
        goalLine: getGoalNotificationLine(wellbeingCopy, goal),
        progressLine: wellbeingCopy.progress(calorieRatio),
      };
      const waterConsumedToday =
        water.lastLoggedOn === todayKey ? water.consumedMl : 0;

      if (isHabitReminderDue(nowMinutes, "10:00", 60) && assistant.proactiveHintsEnabled) {
        maybeSendNotification(
          `${todayKey}-daily-motivation`,
          wellbeingCopy.dailyTitle(assistantDisplayName),
          withPersonalNotificationContext(
            personalization.notificationBody || wellbeingCopy.dailyBody,
            personalContext
          ),
          "/meals?section=add", 10
        );
      }

      if (mealRemindersEnabled) {
        (Object.keys(localizedMealCopy) as MealType[]).forEach((mealType) => {
          const reminderAt = getMealReminderTime(reminderTimes, mealType);
          const hasLoggedMeal = items.some(
            (item) => item.mealType === mealType && isSameLocalDay(item.eatenAt, now)
          );

          if (!hasLoggedMeal && isHabitReminderDue(nowMinutes, reminderAt)) {
            const reminder = getMealReminderCopy(localizedMealCopy, mealType);
            maybeSendNotification(
              `${todayKey}-${mealType}`,
              reminder.title,
              withPersonalNotificationContext(reminder.body, {
                ...personalContext,
                progressLine: "",
              }),
              `/meals?section=add&mealType=${mealType}`, 80
            );
          }
        });
      }

      const canUseCalorieAlerts = user.age >= 18 && !["pregnant", "postpartum", "breastfeeding"].includes(womenHealth.mode);
      if (calorieAlertsEnabled && canUseCalorieAlerts && todayItems.length >= 2 && dailyCalories > 0 && isHabitReminderDue(nowMinutes, "20:00")) {
        if (totalCalories < dailyCalories * 0.72) {
          maybeSendNotification(
            `${todayKey}-calories-low`,
            coachCopy.caloriesLowTitle,
            withPersonalNotificationContext(coachCopy.caloriesLowBody, personalContext),
            "/meals?section=day", 40
          );
        } else if (totalCalories > dailyCalories * 1.12) {
          maybeSendNotification(
            `${todayKey}-calories-high`,
            coachCopy.caloriesHighTitle,
            withPersonalNotificationContext(coachCopy.caloriesHighBody, personalContext),
            "/meals?section=day", 40
          );
        }
      }

      if (
        isHabitReminderDue(nowMinutes, "18:00") &&
        water.reminders.enabled &&
        water.dailyWaterGoal > 0 &&
        waterConsumedToday < water.dailyWaterGoal * 0.6
      ) {
        maybeSendNotification(
          `${todayKey}-water-low`,
          wellbeingCopy.waterTitle,
          withPersonalNotificationContext(wellbeingCopy.waterBody, personalContext),
          "/progress?section=water", 60
        );
      }

      if (
        weeklyCheckIn.enabled &&
        canUseCalorieAlerts &&
        isHabitReminderDue(nowMinutes, "09:00", 60) &&
        getDaysSince(weeklyCheckIn.lastRecordedAt) >= weeklyCheckIn.remindIntervalDays
      ) {
        maybeSendNotification(
          `${todayKey}-weekly-body-update`,
          wellbeingCopy.checkInTitle,
          withPersonalNotificationContext(wellbeingCopy.checkInBody, personalContext),
          "/progress?section=weight", 50
        );
      }

      if (canUseCalorieAlerts && assistant.proactiveHintsEnabled && isHabitReminderDue(nowMinutes, "19:30")) {
        const analysis = generateNutritionCoachAnalysis({
          items,
          dailyCalories,
          goal,
          dietStyle,
          weight: user.weight,
          weightHistory,
          waterHistory: water.history,
        });
        const primaryInsight = analysis.insights.find((insight) => insight.code !== "on_track");

        if (primaryInsight) {
          const body = getCoachInsightBody({
            code: primaryInsight.code,
            analysis,
            copy: coachCopy,
          });

          if (body) {
            maybeSendNotification(
              `${todayKey}-assistant-evening-insight`,
              coachCopy.title(assistantDisplayName),
              withPersonalNotificationContext(body, personalContext),
              "/progress?section=trends", 30
            );
          }
        }
      }
      void deliverHabitNotification({ userId: user.id, now, style: assistant.onboarding.motivationStyle, candidates, isActive: () => active }).catch(() => undefined);
    };

    tick();
    const intervalId = window.setInterval(tick, 60_000);

    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, [
    assistant.name,
    assistant.onboarding,
    assistant.proactiveHintsEnabled,
    calorieAlertsEnabled,
    dailyCalories,
    dietStyle,
    goal,
    items,
    appLanguage,
    mealRemindersEnabled,
    notificationsEnabled,
    reminderTimes,
    user,
    water.consumedMl,
    water.dailyWaterGoal,
    water.history,
    water.lastLoggedOn,
    water.reminders.enabled,
    womenHealth.mode,
    weeklyCheckIn.enabled,
    weeklyCheckIn.lastRecordedAt,
    weeklyCheckIn.remindIntervalDays,
    weightHistory,
  ]);

  return null;
};

export default HabitReminderAgent;
