import type {
  AssistantDietFriction,
  AssistantMotivationStyle,
  AssistantOnboardingProfile,
} from "@domain/profile/types";
import type { AppLanguage } from "@shared/types/i18n";
import type { DailyContext } from "@domain/meal/dailyContext";

export interface AssistantNextStep {
  id: "log_meal" | "photo_meal" | "protein" | "water" | "recipe" | "review" | "support" | "tomorrow";
  label: string;
  reason: string;
  href: string;
  learningHref: string;
}

export interface AssistantPersonalizationPlan {
  frictionLabel: string;
  motivationLabel: string;
  homeLine: string;
  actionHint: string;
  notificationBody: string;
  recommendationHint: string;
  reportHint: string;
  nextStep: AssistantNextStep | null;
}

const nextStepCopy = {
  uk: {
    log_meal: ["Записати прийом їжі", "Спочатку доповнимо записи дня, без висновків із неповних даних."],
    photo_meal: ["Записати їжу з фото", "Для вашого графіка оберемо короткий шлях: фото, перевірка і підтвердження."],
    protein: ["Обрати білковий продукт", "У записах дня білка поки менше цілі. Оберіть продукт, який вам підходить."],
    water: ["Відкрити воду", "У сьогоднішніх записах вода ще нижче вашої цілі."],
    recipe: ["Обрати простий рецепт", "Одна готова ідея замість складного плану харчування."],
    review: ["Переглянути день", "Перевіримо записи без покарань і спроб компенсувати їжу."],
    support: ["Обговорити день з помічником", "Ви обрали підтримку у складних ситуаціях. Оберемо спокійний крок, не суворіші обмеження."],
    tomorrow: ["Обрати ідею на завтра", "Сьогодні вже є записи. Підготуємо просту ідею для наступного дня."],
  },
  pl: {
    log_meal: ["Zapisz posiłek", "Najpierw uzupełnijmy dzień, bez wniosków z niepełnych danych."],
    photo_meal: ["Zapisz posiłek ze zdjęcia", "Przy nieregularnym planie wybierzmy krótką drogę: zdjęcie, sprawdzenie i potwierdzenie."],
    protein: ["Wybierz źródło białka", "W dzisiejszych wpisach białko jest poniżej celu. Wybierz odpowiedni produkt."],
    water: ["Otwórz wodę", "Dzisiejsze zapisy wody są jeszcze poniżej Twojego celu."],
    recipe: ["Wybierz prosty przepis", "Jeden gotowy pomysł zamiast skomplikowanego planu."],
    review: ["Przejrzyj dzień", "Sprawdźmy wpisy bez karania i kompensowania jedzenia."],
    support: ["Omów dzień z asystentem", "Wybrano wsparcie w trudnych sytuacjach. Wybierzmy spokojny krok, nie ostrzejsze ograniczenia."],
    tomorrow: ["Wybierz pomysł na jutro", "Dzisiejsze wpisy już są. Przygotujmy prosty pomysł na następny dzień."],
  },
  en: {
    log_meal: ["Log a meal", "Complete today's records first, without drawing conclusions from missing data."],
    photo_meal: ["Log food from a photo", "For your uneven schedule, use a short path: photo, review, then confirm."],
    protein: ["Choose a protein food", "Today's recorded protein is below your target. Choose a food that suits you."],
    water: ["Open water tracker", "Today's recorded water is still below your target."],
    recipe: ["Choose a simple recipe", "One ready idea instead of a complicated meal plan."],
    review: ["Review today", "Check the records without punishment or compensating for food."],
    support: ["Discuss the day with your assistant", "You chose support for difficult situations. Choose a calm next step, not stricter restrictions."],
    tomorrow: ["Choose an idea for tomorrow", "Today already has records. Prepare a simple idea for the next day."],
  },
} as const;

const RECIPE_IDEAS_ROUTE = "/recipes?section=recipes";
const buildNextStep = (context: DailyContext, friction: AssistantDietFriction, language: AppLanguage, now: Date): AssistantNextStep => {
  const mealQuery = new URLSearchParams({ section: "add", mode: "search", mealType: context.suggestedMealType });
  let id: AssistantNextStep["id"] = "log_meal", href = `/meals?${mealQuery}`;
  const supported = friction === "emotional_eating" || friction === "social_pressure";
  if (context.primaryFocus === "calories_high") {
    id = supported ? "support" : "review"; href = supported ? "/coach?section=chat" : "/meals?section=day";
  } else if (context.today.entries <= 1) {
    if (friction === "chaotic_schedule") { id = "photo_meal"; mealQuery.set("mode", "photo"); href = `/meals?${mealQuery}`; }
    else if (friction === "low_energy" && context.today.entries > 0) { id = "recipe"; href = RECIPE_IDEAS_ROUTE; }
  } else if (context.primaryFocus === "water") {
    id = "water"; href = "/progress?section=water";
  } else if (context.primaryFocus === "protein") {
    id = "protein"; mealQuery.set("focus", "protein"); href = `/meals?${mealQuery}`;
  } else if (context.primaryFocus === "steady" && now.getHours() >= 18) {
    id = friction === "chaotic_schedule" || friction === "evening_snacking" ? "tomorrow" : "review";
    href = id === "tomorrow" ? RECIPE_IDEAS_ROUTE : "/progress?section=trends";
  } else if (supported && context.primaryFocus === "steady") {
    id = "support"; href = "/coach?section=chat";
  } else { id = "recipe"; href = RECIPE_IDEAS_ROUTE; }
  const translated = language === "pl" ? nextStepCopy.pl : language === "en" ? nextStepCopy.en : nextStepCopy.uk;
  const [label, reason] = Object.entries(translated).find(([key]) => key === id)?.[1] ?? translated.log_meal;
  const topic = supported ? "stress" : friction === "evening_snacking" ? "sleep" : id === "water" || friction === "low_energy" ? "water" : "gut";
  return { id, label, reason, href, learningHref: `/community?section=learning&topic=${topic}` };
};

const personalizationCopy = {
  uk: {
    friction: {
      unknown: "потрібно краще зрозуміти складні моменти",
      emotional_eating: "емоційне переїдання",
      chaotic_schedule: "хаотичний графік",
      evening_snacking: "вечірні перекуси",
      low_energy: "низька енергія",
      social_pressure: "соціальний тиск",
    },
    motivation: {
      gentle: "м'яка підтримка",
      direct: "пряма відповідальність",
      energetic: "енергійний темп",
    },
    home: {
      unknown:
        "Я використовую ваші відповіді з онбордингу і буду уточнювати патерни по ходу дня.",
      emotional_eating:
        "Сьогодні я буду знімати напругу до того, як вона перетвориться на імпульсивний перекус.",
      chaotic_schedule:
        "Сьогодні фокус на простих діях у правильний момент, бо графік легко розсипається.",
      evening_snacking:
        "Сьогодні я заздалегідь бережу вечір: білок, вода і спокійний план після вечері.",
      low_energy:
        "Сьогодні я підказуватиму м'які кроки без перевантаження, щоб енергія не просідала.",
      social_pressure:
        "Сьогодні я допоможу тримати план гнучким, навіть якщо поруч чужі вибори й темп.",
    },
    action: {
      gentle: "Почнемо без тиску: один маленький крок уже корисний.",
      direct: "Обираємо дію і закриваємо її зараз.",
      energetic: "Беремо швидкий імпульс і рухаємо день вперед.",
    },
    notification: {
      gentle:
        "Один точний запис, одна порція води і трохи доброти до себе вже роблять день керованим.",
      direct:
        "Один точний запис, одна порція води і один білковий прийом. Закрийте базу без відкладання.",
      energetic:
        "Один запис, одна вода, один білковий рух — і день знову у ваших руках.",
    },
    recommendation: {
      unknown:
        "Порада враховує ваші відповіді з онбордингу і стане точнішою з новими логами.",
      emotional_eating:
        "Тому рекомендація зменшує ризик імпульсивного вибору: ситість, простота і без різких заборон.",
      chaotic_schedule:
        "Тому рекомендація коротка і швидка: її легко виконати навіть у нерівному графіку.",
      evening_snacking:
        "Тому рекомендація захищає вечірній слот і зменшує шанс пізнього перекусу.",
      low_energy:
        "Тому рекомендація не вимагає складної готовки і підтримує рівну енергію.",
      social_pressure:
        "Тому рекомендація лишає гнучкість для соціальних ситуацій без втрати плана.",
    },
    report: {
      unknown:
        "У звітах я буду показувати, які патерни повторюються і що варто уточнити.",
      emotional_eating:
        "У звітах я буду окремо відмічати вечори, паузи між прийомами і тригери переїдання.",
      chaotic_schedule:
        "У звітах я буду виділяти пропущені слоти і час, коли логування найчастіше зривається.",
      evening_snacking:
        "У звітах я буду стежити за вечірнім білком, калоріями після вечері і ритмом сну.",
      low_energy:
        "У звітах я буду дивитись, чи вистачає калорій, води і регулярності для енергії.",
      social_pressure:
        "У звітах я буду підсвічувати дні з відхиленнями, щоб план лишався соціально реалістичним.",
    },
  },
  pl: {
    friction: {
      unknown: "trzeba lepiej poznać trudne momenty",
      emotional_eating: "jedzenie emocjonalne",
      chaotic_schedule: "chaotyczny grafik",
      evening_snacking: "wieczorne podjadanie",
      low_energy: "niska energia",
      social_pressure: "presja społeczna",
    },
    motivation: {
      gentle: "łagodne wsparcie",
      direct: "bezpośrednia odpowiedzialność",
      energetic: "energiczne tempo",
    },
    home: {
      unknown:
        "Korzystam z odpowiedzi z onboardingu i będę doprecyzowywać wzorce w trakcie dnia.",
      emotional_eating:
        "Dziś zdejmuję napięcie zanim zamieni się w impulsywną przekąskę.",
      chaotic_schedule:
        "Dziś liczą się proste ruchy we właściwym momencie, bo grafik łatwo się rozsypuje.",
      evening_snacking:
        "Dziś zawczasu chronię wieczór: białko, woda i spokojny plan po kolacji.",
      low_energy:
        "Dziś podpowiadam łagodne kroki bez przeciążenia, żeby energia nie spadała.",
      social_pressure:
        "Dziś pomagam trzymać plan elastycznie, nawet gdy obok są cudze wybory i tempo.",
    },
    action: {
      gentle: "Zaczynamy bez presji: jeden mały krok już pomaga.",
      direct: "Wybieramy działanie i domykamy je teraz.",
      energetic: "Bierzemy szybki impuls i pchamy dzień do przodu.",
    },
    notification: {
      gentle:
        "Jeden dokładny wpis, jedna porcja wody i trochę życzliwości do siebie już porządkują dzień.",
      direct:
        "Jeden dokładny wpis, jedna porcja wody i jeden białkowy posiłek. Domknij bazę bez odkładania.",
      energetic: "Jeden wpis, jedna woda, jeden białkowy ruch — i dzień wraca w Twoje ręce.",
    },
    recommendation: {
      unknown:
        "Podpowiedź korzysta z odpowiedzi z onboardingu i będzie ostrzejsza z kolejnymi logami.",
      emotional_eating:
        "Dlatego rekomendacja zmniejsza ryzyko impulsu: sytość, prostota i bez ostrych zakazów.",
      chaotic_schedule:
        "Dlatego rekomendacja jest krótka i szybka: da się ją wykonać nawet w nierównym grafiku.",
      evening_snacking:
        "Dlatego rekomendacja chroni wieczorny slot i zmniejsza szansę późnego podjadania.",
      low_energy:
        "Dlatego rekomendacja nie wymaga złożonego gotowania i wspiera równą energię.",
      social_pressure:
        "Dlatego rekomendacja zostawia elastyczność na sytuacje społeczne bez gubienia planu.",
    },
    report: {
      unknown: "W raportach pokażę, które wzorce się powtarzają i co warto doprecyzować.",
      emotional_eating:
        "W raportach osobno oznaczę wieczory, przerwy między posiłkami i wyzwalacze objadania.",
      chaotic_schedule:
        "W raportach wyróżnię pominięte sloty i pory, w których logowanie najczęściej wypada.",
      evening_snacking:
        "W raportach sprawdzę wieczorne białko, kalorie po kolacji i rytm końca dnia.",
      low_energy:
        "W raportach sprawdzę, czy kalorie, woda i regularność wspierają energię.",
      social_pressure:
        "W raportach podświetlę dni z odchyleniami, żeby plan pozostał społecznie realny.",
    },
  },
  en: {
    friction: {
      unknown: "needs more discovery around hard moments",
      emotional_eating: "emotional eating",
      chaotic_schedule: "chaotic schedule",
      evening_snacking: "evening snacking",
      low_energy: "low energy",
      social_pressure: "social pressure",
    },
    motivation: {
      gentle: "gentle support",
      direct: "direct accountability",
      energetic: "energetic momentum",
    },
    home: {
      unknown: "I use your onboarding answers and will sharpen the pattern as the day unfolds.",
      emotional_eating:
        "Today I will lower tension before it turns into an impulsive snack.",
      chaotic_schedule:
        "Today is about simple moves at the right moment, because your schedule can scatter.",
      evening_snacking:
        "Today I am protecting the evening early: protein, water, and a calm plan after dinner.",
      low_energy:
        "Today I will suggest gentle steps without overload so your energy does not dip.",
      social_pressure:
        "Today I will keep the plan flexible around other people's choices and pace.",
    },
    action: {
      gentle: "Start without pressure: one small step already helps.",
      direct: "Pick the action and close it now.",
      energetic: "Take the quick spark and move the day forward.",
    },
    notification: {
      gentle:
        "One accurate log, one water serving, and a little self-kindness already make the day manageable.",
      direct:
        "One accurate log, one water serving, and one protein meal. Close the basics without delay.",
      energetic: "One log, one water, one protein move, and the day is back in your hands.",
    },
    recommendation: {
      unknown: "This tip uses your onboarding answers and will get sharper with more logs.",
      emotional_eating:
        "So this recommendation lowers impulse risk: satiety, simplicity, and no harsh bans.",
      chaotic_schedule:
        "So this recommendation stays short and fast enough for an uneven schedule.",
      evening_snacking:
        "So this recommendation protects the evening slot and lowers late-snack risk.",
      low_energy:
        "So this recommendation avoids complex prep and supports steadier energy.",
      social_pressure:
        "So this recommendation leaves room for social situations without losing the plan.",
    },
    report: {
      unknown: "In reports, I will show repeating patterns and what we should clarify next.",
      emotional_eating:
        "In reports, I will flag evenings, long meal gaps, and overeating triggers separately.",
      chaotic_schedule:
        "In reports, I will highlight missed slots and the times logging most often breaks.",
      evening_snacking:
        "In reports, I will watch evening protein, calories after dinner, and end-of-day rhythm.",
      low_energy:
        "In reports, I will check whether calories, water, and regularity support your energy.",
      social_pressure:
        "In reports, I will surface drift days so the plan stays socially realistic.",
    },
  },
} as const;

type PersonalizationCopy = (typeof personalizationCopy)[keyof typeof personalizationCopy];

const getPersonalizationCopy = (language: AppLanguage): PersonalizationCopy => {
  switch (language) {
    case "uk":
      return personalizationCopy.uk;
    case "pl":
      return personalizationCopy.pl;
    case "en":
    default:
      return personalizationCopy.en;
  }
};

const getFrictionCopy = (
  copy: PersonalizationCopy,
  friction: AssistantDietFriction
): string => {
  switch (friction) {
    case "emotional_eating":
      return copy.friction.emotional_eating;
    case "chaotic_schedule":
      return copy.friction.chaotic_schedule;
    case "evening_snacking":
      return copy.friction.evening_snacking;
    case "low_energy":
      return copy.friction.low_energy;
    case "social_pressure":
      return copy.friction.social_pressure;
    case "unknown":
    default:
      return copy.friction.unknown;
  }
};

const getMotivationCopy = (
  copy: PersonalizationCopy,
  style: AssistantMotivationStyle
): string => {
  switch (style) {
    case "direct":
      return copy.motivation.direct;
    case "energetic":
      return copy.motivation.energetic;
    case "gentle":
    default:
      return copy.motivation.gentle;
  }
};

const getHomeCopy = (
  copy: PersonalizationCopy,
  friction: AssistantDietFriction
): string => {
  switch (friction) {
    case "emotional_eating":
      return copy.home.emotional_eating;
    case "chaotic_schedule":
      return copy.home.chaotic_schedule;
    case "evening_snacking":
      return copy.home.evening_snacking;
    case "low_energy":
      return copy.home.low_energy;
    case "social_pressure":
      return copy.home.social_pressure;
    case "unknown":
    default:
      return copy.home.unknown;
  }
};

const getActionCopy = (
  copy: PersonalizationCopy,
  style: AssistantMotivationStyle
): string => {
  switch (style) {
    case "direct":
      return copy.action.direct;
    case "energetic":
      return copy.action.energetic;
    case "gentle":
    default:
      return copy.action.gentle;
  }
};

const getNotificationCopy = (
  copy: PersonalizationCopy,
  style: AssistantMotivationStyle
): string => {
  switch (style) {
    case "direct":
      return copy.notification.direct;
    case "energetic":
      return copy.notification.energetic;
    case "gentle":
    default:
      return copy.notification.gentle;
  }
};

const getRecommendationCopy = (
  copy: PersonalizationCopy,
  friction: AssistantDietFriction
): string => {
  switch (friction) {
    case "emotional_eating":
      return copy.recommendation.emotional_eating;
    case "chaotic_schedule":
      return copy.recommendation.chaotic_schedule;
    case "evening_snacking":
      return copy.recommendation.evening_snacking;
    case "low_energy":
      return copy.recommendation.low_energy;
    case "social_pressure":
      return copy.recommendation.social_pressure;
    case "unknown":
    default:
      return copy.recommendation.unknown;
  }
};

const getReportCopy = (
  copy: PersonalizationCopy,
  friction: AssistantDietFriction
): string => {
  switch (friction) {
    case "emotional_eating":
      return copy.report.emotional_eating;
    case "chaotic_schedule":
      return copy.report.chaotic_schedule;
    case "evening_snacking":
      return copy.report.evening_snacking;
    case "low_energy":
      return copy.report.low_energy;
    case "social_pressure":
      return copy.report.social_pressure;
    case "unknown":
    default:
      return copy.report.unknown;
  }
};

export const buildAssistantPersonalizationPlan = (
  onboarding: AssistantOnboardingProfile,
  language: AppLanguage,
  options?: { context: DailyContext; now?: Date },
): AssistantPersonalizationPlan => {
  const copy = getPersonalizationCopy(language);
  const friction = onboarding.mainFriction !== "unknown" ? onboarding.mainFriction : onboarding.mainFrictions.find((item) => item !== "unknown") ?? "unknown";
  const frictionLabel =
    onboarding.mainFrictions.length > 0
      ? onboarding.mainFrictions.map((friction) => getFrictionCopy(copy, friction)).join(", ")
      : getFrictionCopy(copy, onboarding.mainFriction);
  const motivationLabel =
    onboarding.motivationStyles.length > 0
      ? onboarding.motivationStyles.map((style) => getMotivationCopy(copy, style)).join(", ")
      : getMotivationCopy(copy, onboarding.motivationStyle);

  return {
    frictionLabel,
    motivationLabel,
    homeLine: getHomeCopy(copy, friction),
    actionHint: getActionCopy(copy, onboarding.motivationStyle),
    notificationBody: getNotificationCopy(copy, onboarding.motivationStyle),
    recommendationHint: getRecommendationCopy(copy, friction),
    reportHint: getReportCopy(copy, friction),
    nextStep: options ? buildNextStep(options.context, friction, language, options.now ?? new Date()) : null,
  };
};

export const formatAssistantMemoryToken = (value: string, language: AppLanguage): string => {
  const copy = getPersonalizationCopy(language);
  switch (value) {
    case "emotional_eating": case "chaotic_schedule": case "evening_snacking": case "low_energy": case "social_pressure":
      return getFrictionCopy(copy, value);
    case "gentle": case "direct": case "energetic": return getMotivationCopy(copy, value);
    case "cut": return language === "pl" ? "Redukcja masy" : language === "en" ? "Weight reduction" : "Зниження ваги";
    case "maintain": return language === "pl" ? "Utrzymanie masy" : language === "en" ? "Weight maintenance" : "Підтримання ваги";
    case "bulk": return language === "pl" ? "Budowa masy" : language === "en" ? "Weight gain" : "Набір ваги";
    case "healthy": return language === "pl" ? "Zdrowe nawyki" : language === "en" ? "Healthy habits" : "Здорові звички";
    default: return value;
  }
};
