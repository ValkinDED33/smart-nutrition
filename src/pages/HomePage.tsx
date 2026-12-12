import { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { motion } from "framer-motion";
import {
  Activity,
  Baby,
  BarChart3,
  BookOpen,
  CalendarCheck,
  Camera,
  ClipboardList,
  ChefHat,
  Droplets,
  HeartPulse,
  ListPlus,
  MessageSquare,
  Plus,
  Search,
  ScanBarcode,
  Scale,
  ShieldCheck,
  Sparkles,
  UserRound,
  UsersRound,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import {
  Box,
  Alert,
  Button,
  Drawer,
  IconButton,
  LinearProgress,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import type { RootState } from "../app/store";
import { selectMealItems } from "../features/meal/selectors";
import { buildWaterStateAfterIncrement } from "../features/water/waterSaveModel";
import { useWaterCloudAction } from "../features/water/useWaterCloudAction";
import { selectDailyMacroTargets, selectLatestBloodPressure } from "../features/profile/selectors";
import { formatDateTime, getLocalDateKey } from "../shared/lib/date";
import { useCurrentDate } from "@shared/lib/useCurrentDate";
import {
  hasWomenHealthContext,
  isWomenHealthVisibleForGender,
} from "@domain/profile/womenHealth";
import { hasActivePregnancyPartnerLink } from "@domain/profile/familyLifecycle";
import { AssistantAvatar } from "@shared/components/AssistantAvatar";
import { buildDailyContext } from "@domain/meal/dailyContext";
import {
  buildAssistantHomeIntelligence,
  type AssistantHomeAction,
} from "@features/assistant/assistantHomeIntelligence";
import { AIDiscoveryCards } from "@features/assistant/AIDiscoveryCards";
import { buildAIDiscoveryTimeline } from "@features/assistant/aiDiscoveryCardsModel";
import { getAssistantDisplayName } from "@features/assistant/assistantDisplayName";
import {
  assistantWorkerTools,
  getAssistantWorkerToolText,
  type AssistantWorkerToolId,
} from "@features/assistant/assistantManifest";
import { useLanguage } from "../shared/language";
import { useAppColorMode } from "../shared/theme/colorMode";
import { bottomSheetVariants, fadeUpVariants } from "@shared/ui/motion";
import { AIMasterBlueprintPanel, SectionCard, SectionTabs } from "@shared/ui";
import SyncStatusChip from "@widgets/SyncStatusChip";
import { CloudSnapshotReturnSync } from "@features/auth/CloudSnapshotReturnSync";
import type { AppLanguage } from "@shared/types/i18n";

const COMMON_KCAL_KEY = "common.kcal";
const COMMON_GRAMS_KEY = "common.g";
const ELEVATED_SURFACE_COLOR = "var(--sn-surface-elevated)";
const ACCENT_SOFT_COLOR = "var(--sn-accent-soft)";
const ALIGN_START = "flex-start";
const HERO_STORY_BORDER = "rgba(255,255,255,0.54)";
const GLASS_PANEL_BORDER = "1px solid rgba(255,255,255,0.16)";
const GLASS_PANEL_DARK_BG = "rgba(15,23,42,0.54)";
const SOFT_WHITE_LINE = "rgba(255,255,255,0.1)";
const SOFT_GLASS_BLUR = "blur(18px)";
const TWO_COLUMN_GRID = "repeat(2, minmax(0, 1fr))";
const THREE_COLUMN_GRID = "repeat(3, minmax(0, 1fr))";
const WEBKIT_LINE_CLAMP_DISPLAY = "-webkit-box";
const MEALS_ROUTE = "/meals";
const RECIPES_ROUTE = "/recipes";
const PROGRESS_ROUTE = "/progress";
const COMMUNITY_ROUTE = "/community";
const PROFILE_ROUTE = "/profile";
const WOMEN_HEALTH_ROUTE = "/women-health";
const REMINDERS_ROUTE = "/reminders";
const PROFILE_SECURITY_ROUTE = "/profile#security";
const HERO_STORY_ACCENT = {
  food: "#0f766e",
  ai: "#2563eb",
  water: "#0284c7",
  action: "#4d7c0f",
} as const;

const homeCopy = {
  uk: {
    assistant: "Помічник",
    greeting: "Привіт, {name}",
    subtitle: "Я поруч: тримаємо день коротко, зрозуміло і без зайвого скролу.",
    caloriesLeft: "Сьогодні залишилось",
    eaten: "З'їдено",
    proteinLeft: "Білка залишилось",
    waterLeft: "Води залишилось",
    nextAction: "Наступна дія",
    assistantAction: "Пропозиція помічника",
    otherActions: "Швидкі альтернативи",
    scan: "Сканувати",
    photo: "Фото блюда",
    mealPlan: "План харчування",
    recipes: "Рецепти",
    community: "Спільнота",
    progress: "Прогрес",
    womenHealth: "Жіночий ритм",
    profile: "Профіль",
    searchFood: "Пошук їжі",
    addManually: "Додати вручну",
    quickAddTitle: "Додати їжу",
    quickAddSubtitle: "Оберіть найшвидший спосіб для цього моменту.",
    heroStoryLabel: "Жива історія дня",
    commandCenterLabel: "AI-командний центр",
    dailyProgress: "Щоденний прогрес",
    statusGood: "Тримаємо темп",
    todayPanel: "Сьогодні",
    remindersPanel: "Найближчі нагадування",
    healthPanel: "Тиск і пульс",
    synced: "Синхронізовано",
    actionPrompt: "Що хочеш зробити сьогодні?",
    actionPromptHelper: "Напиши помічнику або обери швидку дію.",
    openAssistant: "Відкрити помічника",
    plan: "План",
    report: "Звіт",
    nutrition: "Харчування",
    weight: "Вага",
    health: "Тиск і пульс",
    family: "Родина",
    tasks: "Завдання",
    reminders: "Нагадування",
    settings: "Налаштування",
    trends: "Тренди",
    pressure: "Тиск",
    pulse: "Пульс",
    noHealthRecords: "Поки немає записів",
    view: "Переглянути",
    sectionsAriaLabel: "Розділи головної",
    water: "Додати воду",
    waterSaveFailed: "Не вдалося зберегти воду. Спробуйте ще раз.",
    waterSaveInProgress: "Вода вже зберігається. Зачекайте кілька секунд.",
    waterSaveConflict: "Воду змінено на іншому пристрої. Завантажено актуальні дані. Перевірте об'єм перед новим додаванням.",
    waterSaveConflictRecoveryFailed: "Воду змінено на іншому пристрої. Не вдалося завантажити актуальні дані. Оновіть сторінку перед наступною спробою.",
    waterRetryExpired: "Дані води змінилися або почався новий день. Перевірте поточний об'єм перед новим додаванням.",
    waterRetry: "Повторити",
    waterReload: "Оновити сторінку",
    close: "Закрити",
    blueprintTitle: "Патерни взаємодії",
    blueprintSubtitle:
      "Той самий помічник веде день через швидкі дії, живі картки й підтверджені записи.",
    blueprintPatterns: {
      slider: "Слайдер",
      accordion: "AI-відкриття",
      sheet: "Швидка дія",
      expand: "Деталі",
      swipe: "День",
      drag: "Задачі",
      context: "Контекст",
    },
    blueprintPatternDescriptions: {
      slider: "Підібрати їжу, воду або рецепт з поясненням.",
      accordion: "Відкрити користь продуктів і підказки без зайвого шуму.",
      sheet: "Додати їжу, фото, скан або воду з нижнього листа.",
      expand: "Розгорнути картку у повний контекст.",
      swipe: "Перейти до прогресу дня і трендів.",
      drag: "Зібрати нагадування, задачі й сімейний план.",
      context: "Відкрити швидкі дії без переходу: додати, зберегти, змінити.",
    },
    sections: {
      today: "Сьогодні",
      meals: "Харчування",
      water: "Вода",
      progress: "Прогрес",
      assistant: "Асистент",
    },
  },
  pl: {
    assistant: "Asystent",
    greeting: "Cześć, {name}",
    subtitle: "Jestem obok: dzień ma być krótki, czytelny i bez długiego scrolla.",
    caloriesLeft: "Zostało dzisiaj",
    eaten: "Zjedzono",
    proteinLeft: "Białka zostało",
    waterLeft: "Wody zostało",
    nextAction: "Kolejny krok",
    assistantAction: "Propozycja asystenta",
    otherActions: "Szybkie alternatywy",
    scan: "Skanuj",
    photo: "Zdjęcie dania",
    mealPlan: "Plan jedzenia",
    recipes: "Przepisy",
    community: "Społeczność",
    progress: "Postępy",
    womenHealth: "Rytm kobiecy",
    profile: "Profil",
    searchFood: "Szukaj jedzenia",
    addManually: "Dodaj ręcznie",
    quickAddTitle: "Dodaj jedzenie",
    quickAddSubtitle: "Wybierz najszybszy sposób na ten moment.",
    heroStoryLabel: "Żywa historia dnia",
    commandCenterLabel: "Centrum dowodzenia AI",
    dailyProgress: "Dzienny progres",
    statusGood: "Dobre tempo",
    todayPanel: "Dzisiaj",
    remindersPanel: "Najbliższe przypomnienia",
    healthPanel: "Ciśnienie i puls",
    synced: "Zsynchronizowano",
    actionPrompt: "Co chcesz zrobić dzisiaj?",
    actionPromptHelper: "Napisz do asystenta albo wybierz szybką akcję.",
    openAssistant: "Otwórz asystenta",
    plan: "Plan",
    report: "Raport",
    nutrition: "Jedzenie",
    weight: "Waga",
    health: "Ciśnienie i puls",
    family: "Rodzina",
    tasks: "Zadania",
    reminders: "Przypomnienia",
    settings: "Ustawienia",
    trends: "Trendy",
    pressure: "Ciśnienie",
    pulse: "Puls",
    noHealthRecords: "Brak wpisów",
    view: "Zobacz",
    sectionsAriaLabel: "Sekcje strony głównej",
    water: "Dodaj wodę",
    waterSaveFailed: "Nie udało się zapisać wody. Spróbuj ponownie.",
    waterSaveInProgress: "Woda już się zapisuje. Poczekaj kilka sekund.",
    waterSaveConflict: "Zapis wody zmienił się na innym urządzeniu. Wczytano aktualne dane. Sprawdź ilość przed kolejnym dodaniem.",
    waterSaveConflictRecoveryFailed: "Zapis wody zmienił się na innym urządzeniu. Nie udało się wczytać aktualnych danych. Odśwież stronę przed kolejną próbą.",
    waterRetryExpired: "Dane wody zmieniły się lub zaczął się nowy dzień. Sprawdź bieżącą ilość przed kolejnym dodaniem.",
    waterRetry: "Ponów",
    waterReload: "Odśwież stronę",
    close: "Zamknij",
    blueprintTitle: "Wzorce interakcji",
    blueprintSubtitle:
      "Ten sam asystent prowadzi dzień przez szybkie akcje, żywe karty i potwierdzone zapisy.",
    blueprintPatterns: {
      slider: "Slider",
      accordion: "AI odkrycia",
      sheet: "Szybka akcja",
      expand: "Szczegóły",
      swipe: "Dzień",
      drag: "Zadania",
      context: "Kontekst",
    },
    blueprintPatternDescriptions: {
      slider: "Dobierz jedzenie, wodę albo przepis z wyjaśnieniem.",
      accordion: "Otwórz korzyści produktów i podpowiedzi bez nadmiaru.",
      sheet: "Dodaj jedzenie, zdjęcie, skan albo wodę z dolnego panelu.",
      expand: "Rozwiń kartę do pełnego kontekstu.",
      swipe: "Przejdź do postępu dnia i trendów.",
      drag: "Ułóż przypomnienia, zadania i plan rodzinny.",
      context: "Otwórz szybkie akcje bez przejścia: dodaj, zapisz, zmień.",
    },
    sections: {
      today: "Dzisiaj",
      meals: "Jedzenie",
      water: "Woda",
      progress: "Progres",
      assistant: "Asystent",
    },
  },
  en: {
    assistant: "Assistant",
    greeting: "Hi, {name}",
    subtitle: "I am nearby: keep today clear, quick, and without long scrolling.",
    caloriesLeft: "Left today",
    eaten: "Eaten",
    proteinLeft: "Protein left",
    waterLeft: "Water left",
    nextAction: "Next action",
    assistantAction: "Assistant suggestion",
    otherActions: "Quick alternatives",
    scan: "Scan",
    photo: "Meal photo",
    mealPlan: "Meal plan",
    recipes: "Recipes",
    community: "Community",
    progress: "Progress",
    womenHealth: "Women rhythm",
    profile: "Profile",
    searchFood: "Search food",
    addManually: "Add manually",
    quickAddTitle: "Add food",
    quickAddSubtitle: "Choose the fastest method for this moment.",
    heroStoryLabel: "Living day story",
    commandCenterLabel: "AI command center",
    dailyProgress: "Daily progress",
    statusGood: "Good pace",
    todayPanel: "Today",
    remindersPanel: "Upcoming reminders",
    healthPanel: "Pressure and pulse",
    synced: "Synced",
    actionPrompt: "What do you want to do today?",
    actionPromptHelper: "Message the assistant or choose a quick action.",
    openAssistant: "Open assistant",
    plan: "Plan",
    report: "Report",
    nutrition: "Nutrition",
    weight: "Weight",
    health: "Pressure and pulse",
    family: "Family",
    tasks: "Tasks",
    reminders: "Reminders",
    settings: "Settings",
    trends: "Trends",
    pressure: "Pressure",
    pulse: "Pulse",
    noHealthRecords: "No entries yet",
    view: "View",
    sectionsAriaLabel: "Home sections",
    water: "Add water",
    waterSaveFailed: "Could not save water. Please try again.",
    waterSaveInProgress: "Water is already being saved. Please wait a moment.",
    waterSaveConflict: "Water changed on another device. The latest data is loaded. Check the amount before adding water again.",
    waterSaveConflictRecoveryFailed: "Water changed on another device. The latest data could not be loaded. Reload the page before trying again.",
    waterRetryExpired: "Water data changed or a new day started. Check the current amount before adding water again.",
    waterRetry: "Retry",
    waterReload: "Reload page",
    close: "Close",
    blueprintTitle: "Interaction patterns",
    blueprintSubtitle:
      "The same assistant guides the day through quick actions, living cards, and confirmed saves.",
    blueprintPatterns: {
      slider: "Slider",
      accordion: "AI discovery",
      sheet: "Quick action",
      expand: "Details",
      swipe: "Day",
      drag: "Tasks",
      context: "Context",
    },
    blueprintPatternDescriptions: {
      slider: "Pick food, water, or a recipe with an explanation.",
      accordion: "Open product benefits and guidance without extra noise.",
      sheet: "Add food, photo, scan, or water from the bottom sheet.",
      expand: "Expand a card into full context.",
      swipe: "Move into day progress and trends.",
      drag: "Organize reminders, tasks, and family plans.",
      context: "Open quick actions in place: add, save, adjust.",
    },
    sections: {
      today: "Today",
      meals: "Meals",
      water: "Water",
      progress: "Progress",
      assistant: "Assistant",
    },
  },
} as const;

type HomeSection = "today" | "meals" | "water" | "progress" | "assistant";
type HomeCopy = (typeof homeCopy)[keyof typeof homeCopy];
type CommandNavItem = {
  label: string;
  icon: LucideIcon;
  active?: boolean;
  path?: string;
  onClick?: () => void;
};

const getHomeCopy = (language: AppLanguage): HomeCopy => {
  switch (language) {
    case "pl":
      return homeCopy.pl;
    case "en":
      return homeCopy.en;
    case "uk":
    default:
      return homeCopy.uk;
  }
};

const getHomeWorkerToolIcon = (toolId: AssistantWorkerToolId): LucideIcon => {
  switch (toolId) {
    case "planning":
      return CalendarCheck;
    case "nutrition":
      return Utensils;
    case "water":
      return Droplets;
    case "photo":
      return Camera;
    case "telegram":
      return MessageSquare;
    case "health":
      return HeartPulse;
    case "activity":
      return Activity;
    case "family":
      return UsersRound;
    case "reminders":
      return ClipboardList;
    case "chat":
      return Sparkles;
    case "analytics":
      return BarChart3;
    case "safety":
      return ShieldCheck;
    default:
      return Sparkles;
  }
};

const HomePage = () => {
  const navigate = useNavigate();
  const user = useSelector((state: RootState) => state.auth.user);
  const assistant = useSelector((state: RootState) => state.profile.assistant);
  const womenHealth = useSelector((state: RootState) => state.profile.womenHealth);
  const partnerSharing = useSelector((state: RootState) => state.profile.partnerSharing);
  const dailyCalories = useSelector((state: RootState) => state.profile.dailyCalories);
  const water = useSelector((state: RootState) => state.water);
  const items = useSelector(selectMealItems);
  const now = useCurrentDate();
  const macroTargets = useSelector(selectDailyMacroTargets);
  const latestBloodPressure = useSelector(selectLatestBloodPressure);
  const { appLanguage, t } = useLanguage();
  const { isDarkMode } = useAppColorMode();
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<HomeSection>("today");
  const copy = getHomeCopy(appLanguage);
  const waterActionCopy = useMemo(
    () => ({
      saveFailed: copy.waterSaveFailed,
      saveInProgress: copy.waterSaveInProgress,
      saveConflict: copy.waterSaveConflict,
      saveConflictRecoveryFailed: copy.waterSaveConflictRecoveryFailed,
      saveRetryExpired: copy.waterRetryExpired,
    }),
    [copy.waterSaveFailed, copy.waterSaveInProgress, copy.waterSaveConflict, copy.waterSaveConflictRecoveryFailed, copy.waterRetryExpired]
  );
  const {
    clearError: clearWaterActionError,
    error: waterActionError,
    hasRetry: waterActionHasRetry,
    retryLastWaterSave,
    runWaterStateSave,
    saving: savingWater,
    requiresReload: waterRequiresReload,
  } = useWaterCloudAction(waterActionCopy);

  const dailyContext = useMemo(
    () =>
      buildDailyContext({
        items,
        dailyCalories,
        macroTargets,
        waterConsumedMl: water.consumedMl,
        waterLastLoggedOn: water.lastLoggedOn,
        waterTargetMl: water.dailyWaterGoal,
        waterHistory: water.history,
        now,
      }),
    [dailyCalories, items, macroTargets, water.consumedMl, water.dailyWaterGoal, water.lastLoggedOn, water.history, now]
  );
  const totals = dailyContext.today;
  const waterTodayMl = water.lastLoggedOn === getLocalDateKey(now) ? water.consumedMl : 0;
  const intelligence = useMemo(
    () =>
      buildAssistantHomeIntelligence({
        context: dailyContext,
        language: appLanguage,
        onboarding: assistant.onboarding,
        now,
      }),
    [appLanguage, assistant.onboarding, dailyContext, now]
  );
  const heroStory = useMemo(
    () =>
      buildAIDiscoveryTimeline({
        context: dailyContext,
        language: appLanguage,
        primaryAction: intelligence.primaryAction,
      }),
    [appLanguage, dailyContext, intelligence.primaryAction]
  );

  const addWaterFromHome = useCallback(() => {
    const nextWater = buildWaterStateAfterIncrement(water, water.glassSizeMl);

    void runWaterStateSave(nextWater).catch(() => {
      // useWaterCloudAction owns the user-facing error and retry state.
    });
  }, [runWaterStateSave, water]);

  if (!user) {
    return <Typography>{t("dashboard.needLogin")}</Typography>;
  }

  const firstName = user.name.split(" ")[0] || user.name;
  const assistantDisplayName = getAssistantDisplayName(assistant.name, appLanguage);
  const heroTextColor = isDarkMode ? "#ffffff" : "#102a43";
  const heroMutedColor = isDarkMode ? "rgba(226,232,240,0.74)" : "rgba(15,23,42,0.66)";
  const heroOverlineColor = isDarkMode ? "rgba(236,253,245,0.82)" : "#0f766e";
  const heroBorder = isDarkMode ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.74)";
  const heroBackground = isDarkMode
    ? "radial-gradient(circle at 76% 18%, rgba(255,255,255,0.3), transparent 15%), radial-gradient(circle at 76% 42%, rgba(163,230,53,0.32), transparent 25%), radial-gradient(circle at 88% 74%, rgba(20,184,166,0.26), transparent 30%), linear-gradient(135deg, #020617 0%, #07111f 46%, #042f2e 100%)"
    : "radial-gradient(circle at 76% 18%, rgba(255,255,255,0.98), transparent 22%), radial-gradient(circle at 78% 42%, rgba(125,211,252,0.48), transparent 28%), radial-gradient(circle at 88% 74%, rgba(20,184,166,0.24), transparent 32%), radial-gradient(circle at 62% 76%, rgba(187,247,208,0.52), transparent 28%), linear-gradient(135deg, #fbfffe 0%, #effdfa 34%, #e6f7ff 100%)";
  const heroOverlay = isDarkMode
    ? "linear-gradient(90deg, rgba(2,6,23,0.94) 0%, rgba(2,6,23,0.68) 48%, rgba(2,6,23,0.1) 100%)"
    : "linear-gradient(90deg, rgba(255,255,255,0.9) 0%, rgba(240,253,250,0.56) 48%, rgba(240,249,255,0.04) 100%)";
  const heroRing = isDarkMode
    ? "radial-gradient(circle, transparent 41%, rgba(255,255,255,0.2) 42%, rgba(163,230,53,0.34) 48%, rgba(20,184,166,0.12) 56%, transparent 64%)"
    : "radial-gradient(circle, transparent 40%, rgba(255,255,255,0.92) 41%, rgba(14,165,233,0.34) 48%, rgba(20,184,166,0.16) 56%, transparent 64%)";
  const glassMetricBg = isDarkMode ? SOFT_WHITE_LINE : "rgba(255,255,255,0.64)";
  const actionCardBg = isDarkMode ? "rgba(255,255,255,0.88)" : "rgba(255,255,255,0.82)";
  const caloriesLeft = Math.max(dailyCalories - totals.calories, 0);
  const calorieProgress = dailyCalories
    ? Math.min((totals.calories / dailyCalories) * 100, 100)
    : 0;
  const openMealMode = (mode: "search" | "photo" | "barcode") => {
    setQuickAddOpen(false);
    navigate(`/meals?mode=${mode}`);
  };

  const runAssistantAction = (action: AssistantHomeAction) => {
    if (action.kind === "water") {
      addWaterFromHome();
      return;
    }

    if (action.href) {
      navigate(action.href);
      return;
    }

    if (action.kind === "meal_photo") {
      openMealMode("photo");
      return;
    }

    if (action.kind === "meal_scan") {
      openMealMode("barcode");
      return;
    }

    if (action.kind === "recipes") {
      navigate(RECIPES_ROUTE);
      return;
    }

    if (action.kind === "progress") {
      navigate(PROGRESS_ROUTE);
      return;
    }

    const params = new URLSearchParams({ mode: "search" });
    if (action.searchQuery) {
      params.set("suggestion", action.searchQuery);
    }
    navigate(`/meals?${params.toString()}`);
  };

  const canSeeWomenHealthCenter =
    isWomenHealthVisibleForGender(user.gender) ||
    hasWomenHealthContext(womenHealth) ||
    hasActivePregnancyPartnerLink(partnerSharing);
  const familyRoute = canSeeWomenHealthCenter ? WOMEN_HEALTH_ROUTE : COMMUNITY_ROUTE;

  const routeCards = [
    { label: copy.searchFood, icon: Utensils, path: MEALS_ROUTE },
    { label: copy.recipes, icon: BookOpen, path: RECIPES_ROUTE },
    { label: copy.community, icon: UsersRound, path: COMMUNITY_ROUTE },
    { label: copy.progress, icon: BarChart3, path: PROGRESS_ROUTE },
    ...(canSeeWomenHealthCenter
      ? [
          {
            label: copy.womenHealth,
            icon: Baby,
            path: WOMEN_HEALTH_ROUTE,
            testId: "home-women-health-entrypoint",
          },
        ]
      : []),
    { label: copy.profile, icon: UserRound, path: PROFILE_ROUTE },
  ];
  const sections = [
    { id: "today", label: copy.sections.today },
    { id: "meals", label: copy.sections.meals },
    { id: "water", label: copy.sections.water },
    { id: "progress", label: copy.sections.progress },
    { id: "assistant", label: copy.sections.assistant },
  ];
  const mealQuickActions = [
    { label: copy.scan, icon: ScanBarcode, onClick: () => openMealMode("barcode") },
    { label: copy.photo, icon: Camera, onClick: () => openMealMode("photo") },
    { label: copy.searchFood, icon: Search, onClick: () => openMealMode("search") },
    { label: copy.mealPlan, icon: ChefHat, onClick: () => navigate(RECIPES_ROUTE) },
  ];
  const drawerQuickActions = [
    ...mealQuickActions,
    {
      label: copy.water,
      icon: Plus,
      onClick: () => {
        addWaterFromHome();
        setQuickAddOpen(false);
      },
    },
  ];
  const progressCards = routeCards.filter((card) =>
    [PROGRESS_ROUTE, PROFILE_ROUTE, COMMUNITY_ROUTE].includes(card.path)
  );
  const waterProgress = water.dailyWaterGoal
    ? Math.min((waterTodayMl / water.dailyWaterGoal) * 100, 100)
    : 0;
  const proteinProgress = macroTargets.protein
    ? Math.min((totals.protein / macroTargets.protein) * 100, 100)
    : 0;
  const overallProgress = Math.round(
    (calorieProgress + proteinProgress + waterProgress) / 3
  );
  const quickDockActions = assistantWorkerTools.map((tool) => ({
    id: tool.id,
    label: getAssistantWorkerToolText(tool.id, appLanguage, "short"),
    icon: getHomeWorkerToolIcon(tool.id),
    accent: tool.accent,
    onClick: () => {
      if (tool.id === "photo") {
        openMealMode("photo");
        return;
      }

      navigate(tool.route);
    },
  }));
  const MOBILE_QUICK_DOCK_VISIBLE_COUNT = 4;
  const homeBlueprintPatterns = [
    {
      key: "slider",
      label: copy.blueprintPatterns.slider,
      description: copy.blueprintPatternDescriptions.slider,
      icon: ChefHat,
      accent: "#22c55e",
      onClick: () => navigate(RECIPES_ROUTE),
    },
    {
      key: "accordion",
      label: copy.blueprintPatterns.accordion,
      description: copy.blueprintPatternDescriptions.accordion,
      icon: Sparkles,
      accent: "#a855f7",
      onClick: () => navigate("/coach"),
    },
    {
      key: "sheet",
      label: copy.blueprintPatterns.sheet,
      description: copy.blueprintPatternDescriptions.sheet,
      icon: Plus,
      accent: "#14b8a6",
      onClick: () => setQuickAddOpen(true),
    },
    {
      key: "expand",
      label: copy.blueprintPatterns.expand,
      description: copy.blueprintPatternDescriptions.expand,
      icon: ScanBarcode,
      accent: "#38bdf8",
      onClick: () => openMealMode("barcode"),
    },
    {
      key: "swipe",
      label: copy.blueprintPatterns.swipe,
      description: copy.blueprintPatternDescriptions.swipe,
      icon: BarChart3,
      accent: "#f59e0b",
      onClick: () => navigate(PROGRESS_ROUTE),
    },
    {
      key: "drag",
      label: copy.blueprintPatterns.drag,
      description: copy.blueprintPatternDescriptions.drag,
      icon: ClipboardList,
      accent: "#ef4444",
      onClick: () => navigate(REMINDERS_ROUTE),
    },
    {
      key: "context",
      label: copy.blueprintPatterns.context,
      description: copy.blueprintPatternDescriptions.context,
      icon: ListPlus,
      accent: "#f97316",
      onClick: () => setQuickAddOpen(true),
    },
  ];
  const commandNavItems: CommandNavItem[] = [
    { label: copy.sections.today, icon: Sparkles, active: true, path: "/dashboard" },
    { label: copy.nutrition, icon: Utensils, path: MEALS_ROUTE },
    { label: copy.water, icon: Droplets, onClick: addWaterFromHome },
    { label: copy.weight, icon: Scale, path: "/progress?section=weight" },
    { label: copy.health, icon: HeartPulse, path: "/progress?section=body" },
    { label: copy.trends, icon: BarChart3, path: "/progress?section=trends" },
    ...(canSeeWomenHealthCenter
      ? [{ label: copy.womenHealth, icon: Baby, path: WOMEN_HEALTH_ROUTE }]
      : []),
    { label: copy.family, icon: UsersRound, path: familyRoute },
    { label: copy.tasks, icon: ClipboardList, path: REMINDERS_ROUTE },
    { label: copy.reminders, icon: CalendarCheck, path: REMINDERS_ROUTE },
    { label: copy.sections.assistant, icon: Sparkles, path: "/coach" },
    { label: copy.settings, icon: ShieldCheck, path: PROFILE_SECURITY_ROUTE },
  ];
  const statusMetrics = [
    {
      label: t("profile.dailyCalories"),
      value: `${totals.calories.toFixed(0)} / ${dailyCalories}`,
      progress: calorieProgress,
      icon: Utensils,
      color: "#7ddc47",
    },
    {
      label: t("profile.protein"),
      value: `${totals.protein.toFixed(0)} / ${macroTargets.protein} ${t(COMMON_GRAMS_KEY)}`,
      progress: proteinProgress,
      icon: Sparkles,
      color: "#22d3ee",
    },
    {
      label: t("profile.water"),
      value: `${waterTodayMl} / ${water.dailyWaterGoal} ml`,
      progress: waterProgress,
      icon: Droplets,
      color: "#38bdf8",
    },
  ];
  const todaySignals = heroStory.slice(0, 4);
  const reminderSignals = intelligence.secondaryActions.slice(0, 4);

  return (
    <Box
      sx={{
        width: "100%",
        maxWidth: 1280,
        mx: "auto",
        px: { xs: 0.5, sm: 1, md: 0 },
        // `clip` keeps decorative overflow contained without creating a
        // scrollport, so the sticky section tabs can pin below the toolbar.
        overflowX: "clip",
      }}
    >
      <Stack spacing={{ xs: 0.8, md: 2.4 }}>
      <CloudSnapshotReturnSync paused={savingWater || waterRequiresReload || quickAddOpen} />
      {waterActionError ? (
        <Alert
          severity="warning"
          onClose={waterRequiresReload ? undefined : clearWaterActionError}
          action={
            waterRequiresReload ? (
              <Button color="inherit" size="small" onClick={() => window.location.reload()} sx={{ minHeight: 44 }}>
                {copy.waterReload}
              </Button>
            ) : waterActionHasRetry ? (
              <Button
                color="inherit"
                size="small"
                disabled={savingWater || waterRequiresReload}
                onClick={() => {
                  void retryLastWaterSave().catch(() => undefined);
                }}
                sx={{ fontWeight: 900, textTransform: "none" }}
              >
                {copy.waterRetry}
              </Button>
            ) : undefined
          }
        >
          {waterActionError}
        </Alert>
      ) : null}
      {activeSection !== "assistant" ? (
        <Box data-workspace-page="today" data-today-focus="true" sx={{ py: 1, minWidth: 0 }}>
          <Stack spacing={2}>
            <Stack direction="row" spacing={1.5} justifyContent="space-between" alignItems="center">
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                  {new Intl.DateTimeFormat(appLanguage, { weekday: "long", day: "numeric", month: "short" }).format(now)}
                </Typography>
                <Typography component="h1" sx={{ fontSize: 24, fontWeight: 800, lineHeight: 1.25, overflowWrap: "anywhere" }}>
                  {copy.greeting.replace("{name}", assistant.onboarding.preferredName || user.name)}
                </Typography>
              </Box>
              <Box sx={{ width: 72, height: 72, flexShrink: 0 }}>
                <AssistantAvatar name={assistantDisplayName} variant={assistant.companionKind}
                  mood={dailyContext.primaryFocus === "steady" ? "happy" : "coach"} size={72} active />
              </Box>
            </Stack>
            <Box sx={{ borderLeft: "3px solid var(--sn-accent)", pl: 1.5 }}>
              <Typography sx={{ fontWeight: 700, mb: 0.5 }}>{intelligence.headline}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{intelligence.message}</Typography>
            </Box>
            <Button variant="contained" onClick={() => runAssistantAction(intelligence.primaryAction)}
              disabled={intelligence.primaryAction.kind === "water" && savingWater}
              sx={{ minHeight: 48, justifyContent: "space-between", textTransform: "none", borderRadius: 1, fontWeight: 700, px: 2, whiteSpace: "normal" }}>
              {intelligence.primaryAction.label}<Plus size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
            </Button>
            <Box sx={{ display: "grid", gridTemplateColumns: THREE_COLUMN_GRID, gap: 1, py: 1.5, borderBlock: "1px solid var(--sn-border-soft)" }}>
              {statusMetrics.map((metric) => (
                <Box key={metric.label} data-today-metric="true" sx={{ minWidth: 0 }}>
                  <Stack direction="row" spacing={0.6} alignItems="center"><metric.icon size={16} color={metric.color} />
                    <Typography variant="caption" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{metric.label}</Typography>
                  </Stack>
                  <Typography sx={{ fontWeight: 800, fontSize: 16, mt: 0.5, overflowWrap: "anywhere" }}>{metric.value}</Typography>
                </Box>
              ))}
            </Box>
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              <Button startIcon={<Plus size={18} />} onClick={() => setQuickAddOpen(true)} sx={{ minHeight: 44, textTransform: "none" }}>{copy.quickAddTitle}</Button>
              <Button startIcon={<Droplets size={18} />} disabled={savingWater || waterRequiresReload} onClick={addWaterFromHome} sx={{ minHeight: 44, textTransform: "none" }}>{copy.water}</Button>
              <Button startIcon={<MessageSquare size={18} />} onClick={() => navigate("/coach?section=chat")} sx={{ minHeight: 44, textTransform: "none" }}>{copy.assistant}</Button>
              {canSeeWomenHealthCenter ? <Button startIcon={<Baby size={18} />} onClick={() => navigate(WOMEN_HEALTH_ROUTE)}
                data-home-women-health-entrypoint="home-women-health-entrypoint" sx={{ minHeight: 44, textTransform: "none" }}>{copy.womenHealth}</Button> : null}
            </Stack>
          </Stack>
        </Box>
      ) : null}

      <SectionTabs
        sections={sections}
        activeSection={activeSection}
        onChange={(sectionId) => setActiveSection(sectionId as HomeSection)}
        ariaLabel={copy.sectionsAriaLabel}
        stickyOnMobile
        workspace
      />

      {activeSection === "assistant" ? (
      <Paper
        className="sn-companion-panel"
        data-ai-worker-command-center="true"
        data-ai-worker-home-center="true"
        elevation={0}
        sx={{
          position: "relative",
          overflow: "hidden",
          p: { xs: 1, sm: 2, md: 3.2 },
          borderRadius: 1,
          color: heroTextColor,
          minHeight: { xs: "auto", sm: 520, md: 680 },
          border: `1px solid ${heroBorder}`,
          background: heroBackground,
          boxShadow: isDarkMode
            ? "0 34px 110px rgba(2,6,23,0.34)"
            : "0 34px 100px rgba(14,165,233,0.18)",
          "&::before": {
            content: '""',
            position: "absolute",
            inset: 0,
            background: heroOverlay,
          },
          "&::after": {
            content: '""',
            position: "absolute",
            width: { xs: 380, sm: 520, md: 620 },
            height: { xs: 380, sm: 520, md: 620 },
            right: { xs: -172, sm: -110, md: -22 },
            top: { xs: 42, sm: -8, md: -42 },
            borderRadius: "50%",
            background: heroRing,
            filter: isDarkMode
              ? "drop-shadow(0 0 72px rgba(163,230,53,0.24))"
              : "drop-shadow(0 0 72px rgba(14,165,233,0.24))",
            opacity: 0.9,
          },
        }}
      >
        <Box
          data-home-command-center="ecosystem-rail"
          sx={{
            position: "absolute",
            zIndex: 2,
            left: 16,
            top: 18,
            bottom: 18,
            width: 176,
            display: { xs: "none", lg: "flex" },
            flexDirection: "column",
            gap: 0.4,
            p: 1,
            borderRadius: 1,
            border: GLASS_PANEL_BORDER,
            background: isDarkMode
              ? "linear-gradient(180deg, rgba(15,23,42,0.78), rgba(2,6,23,0.54))"
              : "linear-gradient(180deg, rgba(255,255,255,0.76), rgba(240,253,250,0.48))",
            backdropFilter: SOFT_GLASS_BLUR,
          }}
        >
          <Paper
            elevation={0}
            sx={{
              p: 1.2,
              mb: 0.6,
              borderRadius: 1,
              color: heroTextColor,
              bgcolor: "rgba(255,255,255,0.08)",
              border: "1px solid rgba(255,255,255,0.12)",
            }}
          >
            <Typography variant="caption" sx={{ color: heroMutedColor, fontWeight: 900 }}>
              {copy.dailyProgress}
            </Typography>
            <Typography sx={{ fontSize: 28, fontWeight: 950, lineHeight: 1 }}>
              {overallProgress}%
            </Typography>
            <Typography variant="caption" sx={{ color: "#86efac", fontWeight: 900 }}>
              {copy.statusGood}
            </Typography>
          </Paper>
          {commandNavItems.map((item) => {
            const Icon = item.icon;

            return (
              <Button
                key={item.label}
                onClick={() => {
                  if (item.onClick) {
                    item.onClick();
                    return;
                  }
                  if (item.path) {
                    navigate(item.path);
                  }
                }}
                startIcon={<Icon size={17} />}
                sx={{
                  minHeight: 38,
                  justifyContent: ALIGN_START,
                  px: 1.2,
                  borderRadius: 1,
                  textTransform: "none",
                  color: item.active ? "#5eead4" : heroMutedColor,
                  fontWeight: item.active ? 950 : 850,
                  background: item.active
                    ? "linear-gradient(90deg, rgba(20,184,166,0.28), rgba(34,211,238,0.08))"
                    : "transparent",
                  "&:hover": {
                    color: heroTextColor,
                    background: SOFT_WHITE_LINE,
                  },
                }}
              >
                {item.label}
              </Button>
            );
          })}
          <Box sx={{ flex: 1 }} />
          <Box sx={{ px: 1 }}><SyncStatusChip /></Box>
        </Box>

        <Box
          data-home-command-center="live-panels"
          sx={{
            position: "absolute",
            zIndex: 2,
            right: 16,
            top: 28,
            width: 268,
            display: { xs: "none", xl: "grid" },
            gap: 1,
          }}
        >
          <Paper
            elevation={0}
            sx={{
              p: 1.6,
              borderRadius: 1,
              color: heroTextColor,
              border: GLASS_PANEL_BORDER,
              background: GLASS_PANEL_DARK_BG,
              backdropFilter: "blur(20px)",
            }}
          >
            <Stack spacing={1.1}>
              <Stack direction="row" justifyContent="space-between" spacing={1}>
                <Typography sx={{ fontWeight: 950 }}>{copy.remindersPanel}</Typography>
                <Typography variant="caption" sx={{ color: heroMutedColor }}>
                  {copy.todayPanel}
                </Typography>
              </Stack>
              {todaySignals.slice(0, 2).map((item) => (
                <Stack key={item.id} direction="row" spacing={1} alignItems="center">
                  <Box
                    sx={{
                      width: 30,
                      height: 30,
                      borderRadius: "50%",
                      display: "grid",
                      placeItems: "center",
                      bgcolor: "rgba(37,99,235,0.18)",
                      color: "#60a5fa",
                    }}
                  >
                    <Sparkles size={15} />
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 900 }} noWrap>
                      {item.title}
                    </Typography>
                    <Typography variant="caption" sx={{ color: heroMutedColor }} noWrap>
                      {item.metric}
                    </Typography>
                  </Box>
                </Stack>
              ))}
              {reminderSignals.map((action) => (
                <Stack key={`${action.kind}-${action.label}`} direction="row" spacing={1} alignItems="center">
                  <Box
                    sx={{
                      width: 30,
                      height: 30,
                      borderRadius: "50%",
                      display: "grid",
                      placeItems: "center",
                      bgcolor: "rgba(20,184,166,0.18)",
                      color: "#5eead4",
                    }}
                  >
                    <CalendarCheck size={15} />
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 900 }} noWrap>
                      {action.label}
                    </Typography>
                    <Typography variant="caption" sx={{ color: heroMutedColor }} noWrap>
                      {action.helper}
                    </Typography>
                  </Box>
                </Stack>
              ))}
            </Stack>
          </Paper>
          <Paper
            elevation={0}
            sx={{
              p: 1.6,
              borderRadius: 1,
              color: heroTextColor,
              border: GLASS_PANEL_BORDER,
              background: GLASS_PANEL_DARK_BG,
              backdropFilter: "blur(20px)",
            }}
          >
            <Stack spacing={1.2}>
              <Stack direction="row" spacing={1} alignItems="center">
                <HeartPulse size={19} color="#34d399" />
                <Box>
                  <Typography sx={{ fontWeight: 950 }}>{copy.healthPanel}</Typography>
                  <Typography variant="caption" sx={{ color: heroMutedColor }}>
                    {latestBloodPressure ? formatDateTime(latestBloodPressure.recordedAt, appLanguage) : copy.noHealthRecords}
                  </Typography>
                </Box>
              </Stack>
              <Stack direction="row" justifyContent="space-between">
                <Box>
                  <Typography variant="caption" sx={{ color: heroMutedColor }}>
                    {copy.pulse}
                  </Typography>
                  <Typography sx={{ fontWeight: 950 }}>{latestBloodPressure?.pulse ?? "-"}</Typography>
                </Box>
                <Box>
                  <Typography variant="caption" sx={{ color: heroMutedColor }}>
                    {copy.pressure}
                  </Typography>
                  <Typography sx={{ fontWeight: 950 }}>{latestBloodPressure ? `${latestBloodPressure.systolic}/${latestBloodPressure.diastolic} mmHg` : "-"}</Typography>
                </Box>
              </Stack>
              <Button size="small" onClick={() => navigate("/progress?section=body")} sx={{ alignSelf: "flex-start" }}>
                {copy.view}
              </Button>
            </Stack>
          </Paper>
        </Box>

        <Stack
          spacing={{ xs: 0.8, sm: 1.6, md: 2.2 }}
          data-home-command-center="hero-core"
          sx={{
            position: "relative",
            zIndex: 0,
            maxWidth: { md: 640, lg: 760 },
            ml: { lg: "188px", xl: "192px" },
            mr: { xl: "292px" },
          }}
        >
          <Stack spacing={{ xs: 0.55, md: 0.9 }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <Box
                sx={{
                  width: 34,
                  height: 34,
                  borderRadius: "50%",
                  display: "grid",
                  placeItems: "center",
                  color: "#07111f",
                  background: "linear-gradient(135deg, #a3e635, #22d3ee)",
                  boxShadow: "0 0 34px rgba(163,230,53,0.34)",
                }}
              >
                <Sparkles size={17} aria-hidden="true" />
              </Box>
              <Typography
                variant="overline"
                sx={{ color: heroOverlineColor, fontWeight: 900 }}
              >
                Smart Nutrition · AI Companion
              </Typography>
            </Stack>
            <Typography
              component="h1"
              sx={{
                fontWeight: 950,
                fontSize: { xs: 26, sm: 46, md: 64 },
                lineHeight: { xs: 1.02, md: 0.96 },
                letterSpacing: 0,
                textWrap: "balance",
              }}
            >
              {copy.greeting.replace("{name}", firstName)}
            </Typography>
            <Typography
              sx={{
                maxWidth: 620,
                color: heroMutedColor,
                fontSize: { xs: 14.5, md: 19 },
                lineHeight: { xs: 1.38, md: 1.55 },
                fontWeight: 650,
                display: { xs: WEBKIT_LINE_CLAMP_DISPLAY, sm: "block" },
                WebkitLineClamp: { xs: 2, sm: "unset" },
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              {copy.subtitle}
            </Typography>
          </Stack>

          <Box
            aria-label={copy.heroStoryLabel}
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: `repeat(${heroStory.length}, minmax(128px, 1fr))`,
                sm: TWO_COLUMN_GRID,
                md: "repeat(4, minmax(0, 1fr))",
              },
              gap: 0.75,
              overflowX: { xs: "auto", sm: "visible" },
              pb: { xs: 0.2, sm: 0 },
              scrollbarWidth: "none",
              "&::-webkit-scrollbar": { display: "none" },
            }}
          >
            {heroStory.map((item, index) => {
              const accent = HERO_STORY_ACCENT[item.tone];
              const isAction = Boolean(item.action);

              return (
                <Box
                  key={item.id}
                  component={isAction ? "button" : "article"}
                  type={isAction ? "button" : undefined}
                  onClick={item.action ? () => runAssistantAction(item.action as AssistantHomeAction) : undefined}
                  sx={{
                    position: "relative",
                    minHeight: { xs: 54, md: 96 },
                    p: { xs: 0.6, md: 1 },
                    borderRadius: 1,
                    border: `1px solid ${HERO_STORY_BORDER}`,
                    color: heroTextColor,
                    textAlign: "left",
                    background: isDarkMode
                      ? "rgba(255,255,255,0.09)"
                      : "rgba(255,255,255,0.58)",
                    backdropFilter: SOFT_GLASS_BLUR,
                    cursor: isAction ? "pointer" : "default",
                    overflow: "hidden",
                    transition: "transform 160ms ease, border-color 160ms ease",
                    "&:hover": isAction
                      ? {
                          transform: "translateY(-1px)",
                          borderColor: accent,
                        }
                      : undefined,
                    "&:focus-visible": {
                      outline: `2px solid ${accent}`,
                      outlineOffset: 2,
                    },
                    "&::after": {
                      content: '""',
                      position: "absolute",
                      width: { xs: 2, md: 22 },
                      height: { xs: 18, md: 2 },
                      left: { xs: 19, md: "auto" },
                      right: { xs: "auto", md: -12 },
                      bottom: { xs: -10, md: "auto" },
                      top: { xs: "auto", md: 22 },
                      backgroundColor:
                        index === heroStory.length - 1 ? "transparent" : HERO_STORY_BORDER,
                    },
                  }}
                >
                  <Stack spacing={0.38}>
                    <Stack direction="row" spacing={0.7} alignItems="center" minWidth={0}>
                      <Box
                        sx={{
                          width: { xs: 18, md: 24 },
                          height: { xs: 18, md: 24 },
                          borderRadius: "50%",
                          flexShrink: 0,
                          background: accent,
                          boxShadow: `0 0 18px ${accent}55`,
                        }}
                      />
                      <Typography
                        variant="caption"
                        sx={{ color: accent, fontWeight: 950, minWidth: 0 }}
                      >
                        {item.label}
                      </Typography>
                    </Stack>
                    <Typography
                      sx={{
                        fontWeight: 950,
                        lineHeight: 1.15,
                        display: WEBKIT_LINE_CLAMP_DISPLAY,
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                    >
                      {item.title}
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{
                        color: heroMutedColor,
                        fontWeight: 850,
                        display: { xs: "none", sm: "block" },
                      }}
                    >
                      {item.metric}
                    </Typography>
                  </Stack>
                </Box>
              );
            })}
          </Box>

          <Stack
            direction={{ xs: "column", sm: "row" }}
            spacing={{ xs: 0.85, sm: 1.6 }}
            alignItems={{ xs: ALIGN_START, sm: "center" }}
            justifyContent="space-between"
            data-ai-worker-route-item="true"
          >
            <Stack direction="row" spacing={1.4} alignItems="center" minWidth={0}>
              <Box
                sx={{
                  position: "relative",
                  width: { xs: 54, sm: 82 },
                  height: { xs: 54, sm: 82 },
                  borderRadius: 1,
                  display: "grid",
                  placeItems: "center",
                  flexShrink: 0,
                  background:
                    "linear-gradient(135deg, rgba(34,211,238,0.24), rgba(163,230,53,0.18))",
                  border: "1px solid rgba(255,255,255,0.18)",
                  boxShadow: "0 20px 54px rgba(20,184,166,0.22)",
                }}
              >
                  <AssistantAvatar
                    name={assistantDisplayName}
                    variant={assistant.companionKind}
                    mood={dailyContext.primaryFocus === "steady" ? "happy" : "coach"}
                  size={50}
                    active
                  />
              </Box>
              <Stack spacing={0.4} minWidth={0}>
                <Typography variant="overline" sx={{ color: heroMutedColor }}>
                  {copy.assistant} · {intelligence.headline}
                </Typography>
                <Typography
                  component="h1"
                  variant="h4"
                  sx={{
                    fontWeight: 900,
                    overflowWrap: "anywhere",
                        fontSize: { xs: 21, sm: 34 },
                  }}
                >
                  {assistantDisplayName}
                </Typography>
                <Typography sx={{ color: heroMutedColor }}>
                  {copy.assistantAction}
                </Typography>
              </Stack>
            </Stack>
            <IconButton
              aria-label={intelligence.primaryAction.label}
              onClick={() => setQuickAddOpen(true)}
              sx={{
                width: 52,
                height: 52,
                color: "#07111f",
                bgcolor: "rgba(255,255,255,0.92)",
                border: "1px solid rgba(255,255,255,0.7)",
                "&:hover": { bgcolor: "#ffffff" },
              }}
            >
              <Plus size={24} />
            </IconButton>
          </Stack>

          <Stack spacing={0.6}>
              <Typography
                sx={{
                  color: heroMutedColor,
                  maxWidth: 720,
                  display: { xs: "none", sm: "block" },
                }}
              >
                {intelligence.personalizationLine ?? copy.subtitle}
              </Typography>
            <Typography
              sx={{
                color: heroTextColor,
                fontWeight: 900,
                fontSize: { xs: 16, md: 22 },
                lineHeight: { xs: 1.25, md: 1.35 },
                display: { xs: WEBKIT_LINE_CLAMP_DISPLAY, sm: "block" },
                WebkitLineClamp: { xs: 2, sm: "unset" },
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              {intelligence.message}
            </Typography>
          </Stack>

          <Paper
            elevation={0}
            sx={{
              p: { xs: 1, md: 1.6 },
              borderRadius: 1,
              color: heroTextColor,
              bgcolor: glassMetricBg,
              border: `1px solid ${heroBorder}`,
              backdropFilter: SOFT_GLASS_BLUR,
            }}
          >
              <Stack spacing={{ xs: 0.75, md: 1.2 }}>
              <Stack direction="row" justifyContent="space-between" spacing={1}>
                <Typography sx={{ fontWeight: 900 }}>{copy.caloriesLeft}</Typography>
                <Typography sx={{ fontWeight: 900 }}>
                  {caloriesLeft.toFixed(0)} {t(COMMON_KCAL_KEY)}
                </Typography>
              </Stack>
              <LinearProgress
                variant="determinate"
                value={calorieProgress}
                sx={{
                  height: 10,
                  borderRadius: 999,
                    bgcolor: isDarkMode ? "rgba(255,255,255,0.12)" : "rgba(15,23,42,0.08)",
                  "& .MuiLinearProgress-bar": {
                    bgcolor: "#a3e635",
                    boxShadow: "0 0 24px rgba(163,230,53,0.36)",
                  },
                }}
              />
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: {
                    xs: THREE_COLUMN_GRID,
                    sm: THREE_COLUMN_GRID,
                  },
                  gap: { xs: 0.6, sm: 1 },
                }}
              >
                {statusMetrics.map((metric) => (
                  <Box key={metric.label} data-ai-worker-metric="true">
                    <Stack direction="row" spacing={0.8} alignItems="center">
                      <metric.icon size={16} color={metric.color} />
                      <Typography variant="caption" sx={{ color: heroMutedColor }}>
                        {metric.label}
                      </Typography>
                    </Stack>
                    <Typography sx={{ fontWeight: 900, fontSize: { xs: 13, sm: 16 } }}>
                      {metric.value}
                    </Typography>
                    <LinearProgress
                      variant="determinate"
                      value={metric.progress}
                      sx={{
                        mt: 0.6,
                        height: 5,
                        borderRadius: 999,
                        bgcolor: isDarkMode
                          ? SOFT_WHITE_LINE
                          : "rgba(15,23,42,0.08)",
                        "& .MuiLinearProgress-bar": { bgcolor: metric.color },
                      }}
                    />
                  </Box>
                ))}
              </Box>
            </Stack>
          </Paper>

          <Stack spacing={0.8}>
            <Typography variant="caption" sx={{ color: heroMutedColor, fontWeight: 800 }}>
              {copy.assistantAction}
            </Typography>
            <Paper
              component="button"
              type="button"
              onClick={() => runAssistantAction(intelligence.primaryAction)}
              elevation={0}
              sx={{
                p: { xs: 0.82, sm: 1.4 },
                borderRadius: 1,
                cursor: "pointer",
                textAlign: "left",
                color: "#102a43",
                bgcolor: actionCardBg,
                border: "1px solid rgba(255,255,255,0.66)",
                backdropFilter: "blur(16px)",
                "&:hover": { bgcolor: "#ffffff" },
              }}
            >
              <Stack spacing={0.4}>
                <Typography sx={{ fontWeight: 900 }}>
                  {intelligence.primaryAction.label}
                </Typography>
                <Typography
                  variant="body2"
                  color="text.secondary"
                  sx={{
                    display: { xs: WEBKIT_LINE_CLAMP_DISPLAY, sm: "block" },
                    WebkitLineClamp: { xs: 1, sm: "unset" },
                    WebkitBoxOrient: "vertical",
                    overflow: "hidden",
                  }}
                >
                  {intelligence.primaryAction.helper}
                </Typography>
              </Stack>
            </Paper>
          </Stack>

          <Paper
            elevation={0}
            data-home-command-center="assistant-dock"
            data-ai-worker-tool-grid="true"
            sx={{
              p: 1,
              borderRadius: 1,
              color: heroTextColor,
              bgcolor: isDarkMode ? "rgba(15,23,42,0.62)" : "rgba(255,255,255,0.66)",
              border: `1px solid ${heroBorder}`,
              backdropFilter: SOFT_GLASS_BLUR,
            }}
          >
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={{ xs: 0.55, sm: 0.8 }}
              alignItems={{ xs: "stretch", sm: "center" }}
              justifyContent="space-between"
            >
              <Box sx={{ minWidth: 0, pr: { sm: 1 }, display: { xs: "none", sm: "block" } }}>
                <Typography sx={{ fontWeight: 950 }}>{copy.actionPrompt}</Typography>
                <Typography variant="caption" sx={{ color: heroMutedColor }}>
                  {copy.actionPromptHelper}
                </Typography>
              </Box>
              <Stack
                direction="row"
                spacing={0.6}
                sx={{
                  flexWrap: { xs: "nowrap", sm: "wrap" },
                  rowGap: 0.7,
                  overflowX: { xs: "auto", sm: "visible" },
                  scrollbarWidth: "none",
                  "&::-webkit-scrollbar": { display: "none" },
                }}
              >
                {quickDockActions.map((action, index) => {
                  const Icon = action.icon;

                  return (
                    <Button
                      key={action.id}
                      data-ai-worker-tool="true"
                      onClick={action.onClick}
                      startIcon={<Icon size={16} />}
                      variant="outlined"
                      size="small"
                      sx={{
                        display: {
                          xs:
                            index < MOBILE_QUICK_DOCK_VISIBLE_COUNT
                              ? "inline-flex"
                              : "none",
                          sm: "inline-flex",
                        },
                        borderRadius: 999,
                        textTransform: "none",
                        fontWeight: 900,
                        flex: { xs: "0 0 auto", sm: "0 1 auto" },
                        color: heroTextColor,
                        borderColor: isDarkMode
                          ? "rgba(94,234,212,0.28)"
                          : "rgba(13,148,136,0.22)",
                        bgcolor: isDarkMode
                          ? "rgba(255,255,255,0.06)"
                          : "rgba(255,255,255,0.74)",
                        "&:hover": {
                          borderColor: action.accent,
                          bgcolor: isDarkMode
                            ? "rgba(94,234,212,0.12)"
                            : "rgba(240,253,250,0.92)",
                        },
                        "& .MuiButton-startIcon": {
                          color: action.accent,
                        },
                      }}
                    >
                      {action.label}
                    </Button>
                  );
                })}
              </Stack>
            </Stack>
          </Paper>
        </Stack>
        <Box
          aria-hidden
          sx={{
            position: "absolute",
            right: { xs: -10, sm: 42, md: 72 },
            bottom: { xs: 70, sm: 46, md: 36 },
            zIndex: 1,
            width: { xs: 136, sm: 210, md: 270 },
            height: { xs: 136, sm: 210, md: 270 },
            borderRadius: "50%",
            display: { xs: "none", sm: "grid" },
            placeItems: "center",
            background:
              "radial-gradient(circle at 50% 55%, rgba(34,211,238,0.3), rgba(163,230,53,0.16) 44%, transparent 72%)",
            filter: "drop-shadow(0 0 56px rgba(34,211,238,0.28))",
          }}
        >
          <AssistantAvatar
            name={assistantDisplayName}
            variant={assistant.companionKind}
            mood={dailyContext.primaryFocus === "steady" ? "happy" : "coach"}
            size={160}
            active
          />
        </Box>
      </Paper>
      ) : null}

      {activeSection === "assistant" ? (
        <Stack spacing={{ xs: 1, md: 2 }}>
          <AIMasterBlueprintPanel
            eyebrow={copy.commandCenterLabel}
            title={copy.blueprintTitle}
            description={copy.blueprintSubtitle}
            patterns={homeBlueprintPatterns}
            assistantName={assistantDisplayName}
            assistantVariant={assistant.companionKind}
          />

          <AIDiscoveryCards
            context={dailyContext}
            intelligence={intelligence}
            onRunAction={runAssistantAction}
          />

          <SectionCard title={copy.otherActions} tone="info">
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", md: THREE_COLUMN_GRID },
                gap: 1,
              }}
            >
              {intelligence.secondaryActions.map((action) => (
              <Button
                key={`${action.kind}-${action.label}`}
                variant="outlined"
                onClick={() => runAssistantAction(action)}
                sx={{
                  minHeight: 54,
                  borderRadius: 1,
                  textTransform: "none",
                  fontWeight: 900,
                }}
              >
                {action.label}
              </Button>
              ))}
              <Button
                variant="outlined"
                onClick={() => setQuickAddOpen(true)}
                startIcon={<Plus size={18} />}
                sx={{ minHeight: 54, borderRadius: 1, textTransform: "none", fontWeight: 900 }}
              >
                {copy.quickAddTitle}
              </Button>
            </Box>
          </SectionCard>
        </Stack>
      ) : null}

      {activeSection === "meals" ? (
        <SectionCard title={copy.quickAddTitle} description={copy.quickAddSubtitle}>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: TWO_COLUMN_GRID },
              gap: 1,
            }}
          >
            {mealQuickActions.map((action) => {
              const Icon = action.icon;

              return (
                <Button
                  key={action.label}
                  onClick={action.onClick}
                  startIcon={<Icon size={19} />}
                  variant="outlined"
                  sx={{
                    minHeight: 54,
                    justifyContent: ALIGN_START,
                    borderRadius: 1,
                    textTransform: "none",
                    fontWeight: 900,
                  }}
                >
                  {action.label}
                </Button>
              );
            })}
          </Box>
        </SectionCard>
      ) : null}

      {activeSection === "water" ? (
        <SectionCard title={copy.water} tone="info">
          <Button
            variant="contained"
            onClick={addWaterFromHome}
            disabled={savingWater || waterRequiresReload}
            startIcon={<Plus size={18} />}
            sx={{ minHeight: 54, borderRadius: 1, textTransform: "none", fontWeight: 900 }}
          >
            {copy.water}
          </Button>
        </SectionCard>
      ) : null}

      {activeSection === "today" || activeSection === "progress" ? (
        <Box
          sx={{
            display: "grid",
              gridTemplateColumns: {
                xs: `repeat(${
                  activeSection === "today" ? Math.min(routeCards.length, 6) : 3
                }, minmax(116px, 1fr))`,
                sm: `repeat(${
                  activeSection === "today" ? Math.min(routeCards.length, 6) : 3
                }, minmax(0, 1fr))`,
              },
              gap: 1,
              overflowX: { xs: "auto", sm: "visible" },
              pb: { xs: 0.2, sm: 0 },
              scrollbarWidth: "none",
              "&::-webkit-scrollbar": { display: "none" },
          }}
        >
          {(activeSection === "today" ? routeCards : progressCards).map((card) => {
            const Icon = card.icon;

            return (
            <Paper
              key={card.path}
              component="button"
              type="button"
              onClick={() => navigate(card.path)}
              variant="outlined"
              data-home-women-health-entrypoint={card.testId}
              sx={{
                p: { xs: 1, sm: 1.4 },
                minHeight: { xs: 78, sm: 96 },
                borderRadius: 1,
                cursor: "pointer",
                textAlign: "left",
                bgcolor: ELEVATED_SURFACE_COLOR,
                borderColor: "var(--sn-border-soft)",
                "&:hover": {
                  borderColor: "primary.main",
                  bgcolor: ACCENT_SOFT_COLOR,
                },
              }}
            >
              <Stack spacing={0.7}>
                <Icon size={20} />
                <Typography sx={{ fontWeight: 900 }}>{card.label}</Typography>
              </Stack>
            </Paper>
            );
          })}
        </Box>
      ) : null}

      <Drawer
        anchor="bottom"
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        PaperProps={{
          sx: {
            borderRadius: "18px 18px 0 0",
            p: 2,
            maxWidth: 560,
            mx: "auto",
            width: "100%",
          },
        }}
      >
        <Stack
          component={motion.div}
          variants={bottomSheetVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          spacing={1.4}
        >
          <Box
            sx={{
              width: 44,
              height: 4,
              borderRadius: 999,
              bgcolor: "rgba(15,23,42,0.22)",
              mx: "auto",
            }}
          />
          <Stack spacing={0.4}>
            <Typography component="h2" variant="h6" sx={{ fontWeight: 900 }}>
              {copy.quickAddTitle}
            </Typography>
            <Typography color="text.secondary">{copy.quickAddSubtitle}</Typography>
          </Stack>
          {drawerQuickActions.map((action) => {
            const Icon = action.icon;

            return (
              <Button
                component={motion.button}
                variants={fadeUpVariants}
                key={action.label}
                onClick={action.onClick}
                startIcon={<Icon size={19} />}
                variant="outlined"
                sx={{ justifyContent: ALIGN_START, borderRadius: 1, textTransform: "none", fontWeight: 900 }}
              >
                {action.label}
              </Button>
            );
          })}
          <Button onClick={() => setQuickAddOpen(false)} sx={{ textTransform: "none" }}>
            {copy.close}
          </Button>
        </Stack>
      </Drawer>
      </Stack>
    </Box>
  );
};

export default HomePage;
