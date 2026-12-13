import { lazy, Suspense, useMemo, type ReactNode } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { ArrowLeft, ArrowUpRight, ChefHat, Refrigerator, ScanBarcode } from "lucide-react";
import {
  Box,
  Button,
  Chip,
  Divider,
  LinearProgress,
  Paper,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useMediaQuery,
} from "@mui/material";
import type { RootState } from "../app/store";
import { FoodCommandCenter } from "../features/meal/FoodCommandCenter";
import { MealEntryEditorPanel } from "../features/meal/MealEntryEditorPanel";
import { MealEntryDraftList } from "../features/meal/MealEntryDraftList";
import {
  selectTodayMealItems,
  selectTodayMealTotalNutrients,
} from "../features/meal/selectors";
import type { MealEntry, MealType } from "@domain/meal/types";
import { useLanguage } from "../shared/language";
import { getProductDisplayName } from "@domain/products/productDisplay";
import type { AppLanguage } from "@shared/types/i18n";
import {
  LazyModuleBoundary,
  LoadingSkeleton,
  PageShell,
  SectionCard,
  SectionTabs,
} from "@shared/ui";
import {
  createFoodCommandFocusQuery,
  normalizeFoodCommandFocus,
  resolveMealWorkspaceSection,
  resolveMealAddTool,
  isDirectMealCapture,
  type MealAddTool,
  type MealWorkspaceSection,
} from "@features/meal/foodCommandCenterModel";

const BarcodeScanner = lazy(() =>
  import("../features/meal/BarcodeScanner").then((module) => ({
    default: module.BarcodeScanner,
  }))
);
const PhotoMealAssistant = lazy(() =>
  import("../features/meal/PhotoMealAssistant").then((module) => ({
    default: module.PhotoMealAssistant,
  }))
);
const ProductSearch = lazy(() =>
  import("../features/meal/ProductSearch").then((module) => ({
    default: module.ProductSearch,
  }))
);
const QuickMealComposer = lazy(() =>
  import("../features/meal/QuickMealComposer").then((module) => ({
    default: module.QuickMealComposer,
  }))
);
const QuickProductShelf = lazy(() =>
  import("../features/meal/QuickProductShelf").then((module) => ({
    default: module.QuickProductShelf,
  }))
);
const NutritionLibraryPanel = lazy(() => import("../features/meal/NutritionLibraryPanel"));
const DailyHistoryExplorer = lazy(() =>
  import("../features/meal/DailyHistoryExplorer").then((module) => ({
    default: module.DailyHistoryExplorer,
  }))
);
const DailyMicronutrientsCard = lazy(() =>
  import("../features/meal/DailyMicronutrientsCard").then((module) => ({
    default: module.DailyMicronutrientsCard,
  }))
);
const CatalogContributionCard = lazy(() =>
  import("../features/platform/CatalogContributionCard").then((module) => ({
    default: module.CatalogContributionCard,
  }))
);
const TemplateVault = lazy(() =>
  import("../features/meal/TemplateVault").then((module) => ({
    default: module.TemplateVault,
  }))
);
const YesterdayRepeater = lazy(() =>
  import("../features/meal/YesterdayRepeater").then((module) => ({
    default: module.YesterdayRepeater,
  }))
);
const SmartRecommendations = lazy(() =>
  import("../features/meal/SmartRecommendations").then((module) => ({
    default: module.SmartRecommendations,
  }))
);

type MealInputMode = "photo" | "search" | "barcode";

const mealTypes: MealType[] = ["breakfast", "lunch", "dinner", "snack"];
const SURFACE_ELEVATED_BACKGROUND = "var(--sn-surface-elevated)";
const BORDER_SOFT_COLOR = "var(--sn-border-soft)";
const SECONDARY_TEXT_COLOR = "text.secondary";
const COMMON_KCAL_KEY = "common.kcal";
const SINGLE_COLUMN_GRID = "minmax(0, 1fr)";
const MEAL_ADD_LAYOUT_GRID = `${SINGLE_COLUMN_GRID} minmax(300px, 340px)`;
const MEAL_ADD_LAYOUT_GRID_WIDE = `${SINGLE_COLUMN_GRID} 360px`;
const COMPACT_RADIUS = 1;

const normalizeMealInputMode = (value: string | null): MealInputMode =>
  value === "photo" || value === "barcode" ? value : "search";

const mealInputCopy = {
  uk: {
    recipes: "Рецепти",
    fridge: "Холодильник",
    scanAction: "Відкрити сканер",
    loadingModule: "Завантажуємо інструмент",
    moduleErrorTitle: "Інструмент не завантажився",
    moduleErrorBody:
      "З'єднання могло перервати завантаження інструмента. Оновіть його і спробуйте ще раз.",
    reloadModule: "Оновити",
    sectionsAriaLabel: "Розділи харчування",
    addToolsAriaLabel: "Способи додавання їжі",
    sections: {
      day: "День",
      add: "Додати",
      scan: "Сканер",
      saved: "Збережене",
      history: "Історія",
      templates: "Шаблони",
      recommendations: "Поради",
    },
    addTools: {
      quick: "Швидко",
      search: "Пошук",
      favorites: "Обране",
      composer: "Конструктор",
      scanner: "Сканер",
      catalog: "Новий продукт",
    },
    modes: {
      photo: {
        title: "Фото",
        body: "Фото тарілки → чернетка → швидке підтвердження.",
      },
      search: {
        title: "Пошук",
        body: "Назва продукту, улюблені позиції і швидкі порції.",
      },
      barcode: {
        title: "Штрихкод",
        body: "Камера або ручний код з упаковки.",
      },
    } satisfies Record<MealInputMode, { title: string; body: string }>,
  },
  pl: {
    recipes: "Przepisy",
    fridge: "Lodówka",
    scanAction: "Otwórz skaner",
    loadingModule: "Ładujemy narzędzie",
    moduleErrorTitle: "Narzędzie się nie załadowało",
    moduleErrorBody:
      "Połączenie mogło przerwać ładowanie narzędzia. Odśwież je i spróbuj ponownie.",
    reloadModule: "Odśwież",
    sectionsAriaLabel: "Sekcje jedzenia",
    addToolsAriaLabel: "Sposoby dodawania jedzenia",
    sections: {
      day: "Dzień",
      add: "Dodaj",
      scan: "Skaner",
      saved: "Zapisane",
      history: "Historia",
      templates: "Szablony",
      recommendations: "Rekomendacje",
    },
    addTools: {
      quick: "Szybko",
      search: "Szukaj",
      favorites: "Ulubione",
      composer: "Konstruktor",
      scanner: "Skaner",
      catalog: "Nowy produkt",
    },
    modes: {
      photo: {
        title: "Zdjęcie",
        body: "Zdjęcie talerza → szkic → szybkie potwierdzenie.",
      },
      search: {
        title: "Wyszukaj",
        body: "Nazwa produktu, ulubione pozycje i szybkie porcje.",
      },
      barcode: {
        title: "Kod kreskowy",
        body: "Kamera albo ręczny kod z opakowania.",
      },
    } satisfies Record<MealInputMode, { title: string; body: string }>,
  },
  en: {
    recipes: "Recipes",
    fridge: "Fridge",
    scanAction: "Open scanner",
    loadingModule: "Loading tool",
    moduleErrorTitle: "Tool did not load",
    moduleErrorBody:
      "The connection may have interrupted this tool. Refresh it and try again.",
    reloadModule: "Refresh",
    sectionsAriaLabel: "Meal sections",
    addToolsAriaLabel: "Meal add tools",
    sections: {
      day: "Day",
      add: "Add",
      scan: "Scanner",
      saved: "Saved",
      history: "History",
      templates: "Templates",
      recommendations: "Tips",
    },
    addTools: {
      quick: "Quick add",
      search: "Search",
      favorites: "Favorites",
      composer: "Builder",
      scanner: "Scanner",
      catalog: "New product",
    },
    modes: {
      photo: {
        title: "Photo",
        body: "Plate photo -> draft -> quick confirmation.",
      },
      search: {
        title: "Search",
        body: "Product name, favorite items, and quick portions.",
      },
      barcode: {
        title: "Barcode",
        body: "Camera or manual package code.",
      },
    } satisfies Record<MealInputMode, { title: string; body: string }>,
  },
} as const;

const getMealInputCopy = (language: AppLanguage) => {
  switch (language) {
    case "pl":
      return mealInputCopy.pl;
    case "en":
      return mealInputCopy.en;
    case "uk":
    default:
      return mealInputCopy.uk;
  }
};

const createEmptyMealGroups = (): Record<MealType, MealEntry[]> => ({
  breakfast: [],
  lunch: [],
  dinner: [],
  snack: [],
});

const addEntryToMealGroups = (
  groups: Record<MealType, MealEntry[]>,
  item: MealEntry
) => {
  switch (item.mealType) {
    case "lunch":
      groups.lunch.push(item);
      return groups;
    case "dinner":
      groups.dinner.push(item);
      return groups;
    case "snack":
      groups.snack.push(item);
      return groups;
    case "breakfast":
    default:
      groups.breakfast.push(item);
      return groups;
  }
};

const getMealEntriesForType = (
  groups: Record<MealType, MealEntry[]>,
  mealType: MealType
) => {
  switch (mealType) {
    case "lunch":
      return groups.lunch;
    case "dinner":
      return groups.dinner;
    case "snack":
      return groups.snack;
    case "breakfast":
    default:
      return groups.breakfast;
  }
};

type MealSection = MealWorkspaceSection;
type AddTool = MealAddTool;

const MealBuilderPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const items = useSelector(selectTodayMealItems);
  const dailyCalories = useSelector(
    (state: RootState) => state.profile.dailyCalories
  );
  const totals = useSelector(selectTodayMealTotalNutrients);
  const mealType = mealTypes.find((type) => type === searchParams.get("mealType")) ?? "breakfast";
  const setMealType = (value: MealType) => setSearchParams((current) => {
    const next = new URLSearchParams(current); next.set("mealType", value); return next;
  });
  const { appLanguage, t } = useLanguage();
  const copy = getMealInputCopy(appLanguage);
  const inputMode = normalizeMealInputMode(searchParams.get("mode"));
  const commandFocus = normalizeFoodCommandFocus(searchParams.get("focus"));
  const commandFocusQuery = createFoodCommandFocusQuery(commandFocus) || (searchParams.get("suggestion") ?? "").trim().slice(0, 120);
  const isMobileMealOverview = useMediaQuery("(max-width: 899.95px)");
  const activeSection = resolveMealWorkspaceSection(searchParams, isMobileMealOverview);
  const setActiveSection = (section: MealSection) => setSearchParams((current) => {
    const next = new URLSearchParams(current);
    next.set("section", section); next.delete("focus");
    next.set("mealType", displayedMealType);
    if (section === "scan") next.set("mode", "barcode");
    else next.delete("mode");
    return next;
  });
  const activeAddTool = resolveMealAddTool(searchParams);
  const isDirectCaptureMode = isDirectMealCapture(activeSection, inputMode);
  const displayedMealType = commandFocus === "protein" && !searchParams.has("mealType") ? "lunch" : mealType;
  const displayedActiveSection =
    commandFocus && !isDirectCaptureMode ? "add" : activeSection;
  const displayedActiveAddTool =
    commandFocus && !isDirectCaptureMode ? "search" : activeAddTool;
  const setActiveAddTool = (tool: AddTool) => setSearchParams((current) => {
    const next = new URLSearchParams(current);
    next.set("section", "add");
    next.set("mode", "search");
    next.set("tool", tool);
    next.set("mealType", displayedMealType);
    next.delete("focus");
    return next;
  });

  const mealLabels: Record<MealType, string> = {
    breakfast: t("mealType.breakfast"),
    lunch: t("mealType.lunch"),
    dinner: t("mealType.dinner"),
    snack: t("mealType.snack"),
  };
  const getMealLabel = (value: MealType) => {
    switch (value) {
      case "lunch":
        return mealLabels.lunch;
      case "dinner":
        return mealLabels.dinner;
      case "snack":
        return mealLabels.snack;
      case "breakfast":
      default:
        return mealLabels.breakfast;
    }
  };

  const caloriePercent = dailyCalories
    ? Math.min((totals.calories / dailyCalories) * 100, 100)
    : 0;

  const groupedEntries = useMemo(() => {
    return items.reduce<Record<MealType, MealEntry[]>>(
      (accumulator, item) => addEntryToMealGroups(accumulator, item),
      createEmptyMealGroups()
    );
  }, [items]);

  const handleInputModeChange = (mode: MealInputMode) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("mode", mode);
    nextParams.set("section", mode === "barcode" ? "scan" : "add");
    nextParams.set("mealType", displayedMealType);
    nextParams.delete("focus");
    setSearchParams(nextParams);
  };

  const openScanner = () => {
    handleInputModeChange("barcode");
  };

  const openFoodCommandTarget = (
    target: "search" | "photo" | "barcode" | "composer" | "favorites" | "catalog"
  ) => {
    if (target === "barcode") {
      openScanner();
      return;
    }

    if (target === "photo") {
      handleInputModeChange("photo");
      return;
    }

    setActiveAddTool(target);
  };

  const openProductSearchFromScanner = () => {
    setActiveAddTool("search");
  };

  const sections = [
    { id: "day", label: copy.sections.day },
    { id: "add", label: copy.sections.add },
    { id: "scan", label: copy.sections.scan },
    { id: "saved", label: copy.sections.saved },
    { id: "history", label: copy.sections.history },
    { id: "templates", label: copy.sections.templates },
    { id: "recommendations", label: copy.sections.recommendations },
  ];
  const addToolSections = [
    { id: "quick", label: copy.addTools.quick },
    { id: "search", label: copy.addTools.search },
    { id: "favorites", label: copy.addTools.favorites },
    { id: "composer", label: copy.addTools.composer },
    { id: "scanner", label: copy.addTools.scanner },
    { id: "catalog", label: copy.addTools.catalog },
  ];
  const renderLazyModule = (title: string, children: ReactNode) => (
    <LazyModuleBoundary
      errorTitle={copy.moduleErrorTitle}
      errorBody={copy.moduleErrorBody}
      reloadLabel={copy.reloadModule}
      resetKey={title}
      diagnosticLabel={`meal-builder:${title}`}
    >
      <Suspense
        fallback={
          <Stack spacing={1.25}>
            <Typography color="text.secondary" role="status" sx={{ fontWeight: 800 }}>
              {copy.loadingModule}: {title}
            </Typography>
            <LoadingSkeleton compact titleRows={0} bodyRows={2} ariaLabel={`${copy.loadingModule}: ${title}`} />
          </Stack>
        }
      >
        {children}
      </Suspense>
    </LazyModuleBoundary>
  );

  const mealTypeSelector = (
    <SectionCard>
      <Stack spacing={{ xs: 1.25, md: 2 }}>
        <Typography
          component="h2"
          variant="h6"
          sx={{ fontWeight: 800, fontSize: { xs: 18, md: 20 } }}
        >
          {t("mealBuilder.chooseMeal")}
        </Typography>
        <ToggleButtonGroup
          exclusive
          value={displayedMealType}
          onChange={(_, value) => {
            if (value) setMealType(value);
          }}
          sx={{
            flexWrap: "wrap",
            gap: 1,
            "& .MuiToggleButton-root": {
              flexGrow: 1,
              borderRadius: COMPACT_RADIUS,
              minWidth: { xs: "calc(50% - 4px)", sm: 140 },
              py: { xs: 0.9, sm: 1 },
              fontSize: { xs: 14, sm: 15 },
              textTransform: "none",
            },
          }}
        >
          {mealTypes.map((value) => (
            <ToggleButton key={value} value={value}>
              {getMealLabel(value)}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Stack>
    </SectionCard>
  );
  const directCaptureModule = inputMode === "barcode"
    ? (
        <Stack spacing={3} data-meal-builder-direct-capture="barcode">
          {mealTypeSelector}
          {renderLazyModule(copy.modes.barcode.title, (
            <BarcodeScanner
              mealType={displayedMealType}
              onOpenProductSearch={openProductSearchFromScanner}
            />
          ))}
        </Stack>
      )
    : inputMode === "photo"
      ? (
        <Stack spacing={3} data-meal-builder-direct-capture="photo">
          {mealTypeSelector}
          {renderLazyModule(copy.modes.photo.title, (
            <PhotoMealAssistant mealType={displayedMealType} />
          ))}
        </Stack>
        )
      : null;

  const diaryContent = (
    <Stack spacing={2}>
      <MealEntryDraftList />
      <Typography component="h2" variant="h6" sx={{ fontWeight: 800 }}>
        {t("mealBuilder.diary")}
      </Typography>

      {mealTypes.map((group) => {
        const groupEntries = getMealEntriesForType(groupedEntries, group);

        return (
        <Stack key={group} spacing={1.2}>
          <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
            <Typography sx={{ fontWeight: 800 }}>{getMealLabel(group)}</Typography>
            <Chip
              label={`${groupEntries.length} ${t("mealBuilder.items")}`}
              size="small"
            />
          </Stack>

          {groupEntries.length === 0 ? (
            <Typography color={SECONDARY_TEXT_COLOR}>{t("mealBuilder.noEntries")}</Typography>
          ) : (
            groupEntries.map((item) => {
              const entryCalories =
                (item.product.nutrients.calories * item.quantity) / 100;

              return (
                <Paper
                  key={item.id}
                  variant="outlined"
                  sx={{
                    p: 1.5,
                    borderRadius: COMPACT_RADIUS,
                    backgroundColor: SURFACE_ELEVATED_BACKGROUND,
                    borderColor: BORDER_SOFT_COLOR,
                  }}
                >
                  <Stack
                    direction={{ xs: "column", sm: "row" }}
                    justifyContent="space-between"
                    spacing={1}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 700 }}>
                        {getProductDisplayName(item.product, appLanguage)}
                      </Typography>
                      <Typography color={SECONDARY_TEXT_COLOR} variant="body2">
                        {item.quantity} {item.product.unit} - {entryCalories.toFixed(0)}{" "}
                        {t(COMMON_KCAL_KEY)}
                      </Typography>
                    </Box>
                    <MealEntryEditorPanel entry={item} />
                  </Stack>
                </Paper>
              );
            })
          )}

          <Divider />
        </Stack>
        );
      })}
    </Stack>
  );

  return (
    <PageShell
      title={t("mealBuilder.title")}
      workspace
      action={
        <Button
          variant={isDirectCaptureMode ? "outlined" : "contained"}
          startIcon={isDirectCaptureMode ? <ArrowLeft size={18} /> : <ScanBarcode size={18} />}
          onClick={isDirectCaptureMode ? () => setActiveSection("day") : openScanner}
          sx={{
            minHeight: 44,
            width: { xs: "100%", md: "auto" },
            textTransform: "none",
            fontWeight: 900,
            borderRadius: COMPACT_RADIUS,
          }}
        >
          {isDirectCaptureMode ? t("mealBuilder.diary") : copy.scanAction}
        </Button>
      }
      maxWidth={1480}
      compact
    >
      <SectionCard tone="premium">
        <Stack spacing={{ xs: 1, md: 1.5 }}>
          <Typography variant="body2">
            {t("mealBuilder.calories")}: {totals.calories.toFixed(0)} / {dailyCalories}{" "}
            {t(COMMON_KCAL_KEY)}
          </Typography>
          <LinearProgress
            variant="determinate"
            value={caloriePercent}
            sx={{ height: 12, borderRadius: 999 }}
          />
        </Stack>
      </SectionCard>

      {isDirectCaptureMode ? directCaptureModule : null}

      {!isDirectCaptureMode ? (
        <SectionTabs
          sections={sections}
          activeSection={displayedActiveSection}
          onChange={(sectionId) => setActiveSection(sectionId as MealSection)}
          ariaLabel={copy.sectionsAriaLabel}
          stickyOnMobile
          workspace
        />
      ) : null}

      {displayedActiveSection === "add" && !isDirectCaptureMode ? (
        <Stack spacing={{ xs: 1.25, md: 3 }} sx={{ minWidth: 0 }}>
          <SectionTabs
            sections={addToolSections}
            activeSection={displayedActiveAddTool}
            onChange={(sectionId) => setActiveAddTool(sectionId as AddTool)}
            ariaLabel={copy.addToolsAriaLabel}
            workspace
          />
          {mealTypeSelector}

      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: SINGLE_COLUMN_GRID,
            lg: MEAL_ADD_LAYOUT_GRID,
            xl: MEAL_ADD_LAYOUT_GRID_WIDE,
          },
          gap: { xs: 2, lg: 2.5 },
          alignItems: "start",
          minWidth: 0,
          width: "100%",
          // `clip` avoids creating a scrollport around the sticky tabs.
          overflowX: "clip",
        }}
      >
        <Stack spacing={3} sx={{ minWidth: 0 }}>
          <Stack spacing={2} sx={{ minWidth: 0 }}>
            {displayedActiveAddTool === "quick" ? (
              <FoodCommandCenter mealType={displayedMealType} initialQuery={commandFocusQuery} onOpenTarget={openFoodCommandTarget} />
            ) : null}
            {displayedActiveAddTool === "search"
              ? renderLazyModule(copy.addTools.search, (
                  <ProductSearch key={`${displayedMealType}:${commandFocusQuery}`} mealType={displayedMealType} initialQuery={commandFocusQuery} />
                ))
              : null}
            {displayedActiveAddTool === "favorites" ? (
              renderLazyModule(copy.addTools.favorites, (
                <QuickProductShelf mealType={displayedMealType} />
              ))
            ) : null}
            {displayedActiveAddTool === "composer" ? (
              renderLazyModule(copy.addTools.composer, (
                <QuickMealComposer mealType={displayedMealType} />
              ))
            ) : null}
            {displayedActiveAddTool === "catalog" ? (
              renderLazyModule(copy.addTools.catalog, <CatalogContributionCard compact />)
            ) : null}
            {displayedActiveAddTool === "scanner" ? (
              renderLazyModule(copy.addTools.scanner, (
                <BarcodeScanner
                  mealType={displayedMealType}
                  onOpenProductSearch={openProductSearchFromScanner}
                />
              ))
            ) : null}
          </Stack>
        </Stack>

        <Stack spacing={3} sx={{ display: { xs: "none", lg: "block" }, minWidth: 0 }}>
          <SectionCard>
            <Box
            sx={{
              position: { lg: "sticky" },
              top: { lg: 96 },
              maxHeight: { lg: "calc(100vh - 120px)" },
              overflowY: { lg: "auto" },
            }}
          >
            {diaryContent}
            </Box>
          </SectionCard>
        </Stack>
      </Box>
        </Stack>
      ) : null}

      {displayedActiveSection === "scan" && !isDirectCaptureMode ? (
        <Stack spacing={3}>
          {mealTypeSelector}
          {renderLazyModule(copy.sections.scan, (
            <BarcodeScanner
              mealType={displayedMealType}
              onOpenProductSearch={openProductSearchFromScanner}
            />
          ))}
        </Stack>
      ) : null}

      {displayedActiveSection === "day" ? (
        <Stack spacing={3}>
          <SectionCard>{diaryContent}</SectionCard>
          {renderLazyModule(copy.sections.day, <DailyMicronutrientsCard />)}
        </Stack>
      ) : null}

      {displayedActiveSection === "history" ? (
        renderLazyModule(copy.sections.history, (
          <DailyHistoryExplorer />
        ))
      ) : null}

      {displayedActiveSection === "saved" ? (
        renderLazyModule(copy.sections.saved, (
          <NutritionLibraryPanel mealType={displayedMealType} mode="saved" />
        ))
      ) : null}

      {displayedActiveSection === "templates" ? (
        <Stack spacing={2} sx={{ minWidth: 0 }}>
          {mealTypeSelector}
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            <Button component={RouterLink} to={`/recipes?section=recipes&mealType=${displayedMealType}`}
              startIcon={<ChefHat size={18} />} endIcon={<ArrowUpRight size={16} />}
              sx={{ minHeight: 44 }}>
              {copy.recipes}
            </Button>
            <Button component={RouterLink} to={`/recipes?section=fridge&mealType=${displayedMealType}`}
              startIcon={<Refrigerator size={18} />} endIcon={<ArrowUpRight size={16} />}
              sx={{ minHeight: 44 }}>
              {copy.fridge}
            </Button>
          </Stack>
          {renderLazyModule(copy.sections.templates, (
            <Stack spacing={2} sx={{ minWidth: 0 }}>
              <Box sx={{ maxWidth: { sm: 360 }, width: "100%" }}><YesterdayRepeater /></Box>
              <TemplateVault mealType={displayedMealType} />
            </Stack>
          ))}
        </Stack>
      ) : null}

      {displayedActiveSection === "recommendations" ? (
        renderLazyModule(copy.sections.recommendations, (
          <SmartRecommendations />
        ))
      ) : null}
    </PageShell>
  );
};

export default MealBuilderPage;
