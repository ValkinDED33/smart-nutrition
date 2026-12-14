import { lazy, Suspense, useEffect, useState } from "react";
import { shallowEqual, useDispatch, useSelector } from "react-redux";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  InputAdornment,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { BookOpen, Plus, Search, Share2, Star, Utensils } from "lucide-react";
import {
  getProductDisplayName,
  getProductSourceLabel,
} from "@domain/products/productDisplay";
import { recipes } from "@domain/meal/recipes";
import { getRecipeDisplayText } from "@domain/meal/recipeDisplay";
import type { MealTemplate, MealType, Recipe } from "@domain/meal/types";
import type { Product } from "@domain/products/types";
import {
  productMatchesPreferences,
  recipeMatchesPreferences,
} from "@domain/user/preferences";
import type { RootState, AppDispatch } from "../../app/store";
import { useLanguage } from "../../shared/language";
import { SectionCard } from "../../shared/ui/SectionCard";
import { SectionHeader } from "../../shared/ui/SectionHeader";
import { SectionTabs } from "../../shared/ui/SectionTabs";
import type { AppLanguage } from "../../shared/types/i18n";
import { selectMealTemplates, selectSavedProducts } from "./selectors";
import { searchProducts } from "../../shared/api/products";
import { captureRemoteStateOwner } from "@shared/lib/remoteStateCache";
import {
  normalizeProductLookupQuery,
  shouldRunOnlineProductLookup,
} from "./productLookupUiModel";
import {
  addMealEntriesToCloud,
  applyMealTemplateInCloud,
  saveMealProductToCloud,
} from "./mealCloudSync";
import { createMealEntryDraft, createTemplateEntries } from "./mealSaveModel";
import { useMealActionFeedback } from "./useMealActionFeedback";
import { getNutrientLabel } from "@domain/meal/nutrients";
import { getCatalogRecipeCopy } from "./catalogRecipeCopy";
const RecipePublicationDialog = lazy(() => import("./RecipePublicationDialog").then((module) => ({ default: module.RecipePublicationDialog })));

type LibraryMode = "library" | "saved";
type InnerTab = "products" | "dishes" | "articles";

interface NutritionLibraryPanelProps {
  mealType: MealType;
  mode?: LibraryMode;
}

const PRODUCT_CARD_GRID = "repeat(auto-fit, minmax(min(100%, 220px), 1fr))";
const DISH_CARD_GRID = "repeat(auto-fit, minmax(min(100%, 260px), 1fr))";
const LIBRARY_CARD_BORDER = "1px solid var(--sn-border-soft)";
const LIBRARY_CARD_BACKGROUND = "var(--sn-surface-elevated)";
const MOBILE_LIBRARY_SNAP = "x proximity";
const MOBILE_LIBRARY_RAIL = {
  display: { xs: "flex", sm: "grid" },
  gridTemplateColumns: { sm: PRODUCT_CARD_GRID },
  gap: 1,
  overflowX: { xs: "auto", sm: "visible" },
  scrollSnapType: { xs: MOBILE_LIBRARY_SNAP, sm: "none" },
  pb: { xs: 0.5, sm: 0 },
  mx: { xs: -1, sm: 0 },
  px: { xs: 1, sm: 0 },
};
const MOBILE_DISH_RAIL = {
  display: { xs: "flex", sm: "grid" },
  gridTemplateColumns: { sm: DISH_CARD_GRID },
  gap: 1,
  overflowX: { xs: "auto", sm: "visible" },
  scrollSnapType: { xs: MOBILE_LIBRARY_SNAP, sm: "none" },
  pb: { xs: 0.5, sm: 0 },
  mx: { xs: -1, sm: 0 },
  px: { xs: 1, sm: 0 },
};

const formatLibraryMacro = (
  key: "protein" | "fat" | "carbs",
  value: number,
  language: AppLanguage,
  gramLabel: string,
) => `${getNutrientLabel(key, language)} ${value.toFixed(1)} ${gramLabel}`;

const copy = {
  uk: {
    libraryTitle: "Онлайн-каталог",
    libraryDescription:
      "Продукти беруться з онлайн-каталогу. Якщо позиції немає, додайте її в спільну базу.",
    savedTitle: "Збережене",
    savedDescription:
      "Ваші обрані продукти, власні страви, рецепти й збережені матеріали в одному місці.",
    products: "Продукти",
    dishes: "Страви",
    articles: "Статті",
    search: "Пошук в онлайн-каталозі",
    onlineProducts: "Продукти",
    readyMeals: "Готові страви",
    savedProducts: "Обрані продукти",
    builtInRecipes: "Рецепти",
    savedDishes: "Ваші збережені страви",
    savedArticles: "Збережені матеріали",
    myHubTitle: "Моя бібліотека",
    myHubDescription:
      "Усе ваше збережене в одному місці: продукти для швидкого додавання, власні страви і матеріали зі спільноти.",
    openSection: "Відкрити",
    noSavedProducts: "Збережених продуктів ще немає.",
    noSavedDishes: "Збережених страв ще немає.",
    noSavedArticles: "Збережених матеріалів ще немає.",
    noResults: "Нічого не знайдено. Спробуйте іншу назву продукту або страви.",
    startSearch:
      "Почніть вводити назву, щоб підтягнути продукти з онлайн-каталогу.",
    loading: "Шукаю в онлайн-каталозі...",
    unavailableTitle: "Онлайн-каталог тимчасово недоступний",
    unavailableBody:
      "Це не порожня база: онлайн-каталог тимчасово не відповів. Спробуйте ще раз.",
    retry: "Спробувати ще раз",
    add100: "Додати 100",
    save: "Зберегти",
    apply: "Застосувати",
    kcal: "ккал",
    ingredients: "інгредієнти",
    community: "Спільнота",
    online: "Онлайн",
    scanner: "Сканер",
    saving: "Зберігаю в хмару...",
    confirmedAdd: "Додано до поточного прийому їжі та підтверджено хмарою.",
    confirmedSave: "Збережено у вашій бібліотеці та підтверджено хмарою.",
    confirmedApply: "Шаблон застосовано і підтверджено хмарою.",
    failedAdd: "Не вдалося додати продукт.",
    failedSave: "Не вдалося зберегти продукт.",
    failedApply: "Не вдалося застосувати шаблон.",
    sectionsAriaLabel: "Розділи бібліотеки харчування",
  },
  pl: {
    libraryTitle: "Katalog online",
    libraryDescription:
      "Produkty pochodzą z katalogu online. Jeśli czegoś brakuje, dodaj wpis do wspólnej bazy.",
    savedTitle: "Zapisane",
    savedDescription:
      "Ulubione produkty, własne dania, przepisy i zapisane materiały w jednym miejscu.",
    products: "Produkty",
    dishes: "Dania",
    articles: "Artykuły",
    search: "Szukaj w katalogu online",
    onlineProducts: "Produkty",
    readyMeals: "Gotowe dania",
    savedProducts: "Ulubione produkty",
    builtInRecipes: "Przepisy",
    savedDishes: "Twoje zapisane dania",
    savedArticles: "Zapisane materiały",
    myHubTitle: "Moja biblioteka",
    myHubDescription:
      "Wszystko zapisane w jednym miejscu: produkty do szybkiego dodania, własne dania i materiały ze społeczności.",
    openSection: "Otwórz",
    noSavedProducts: "Nie masz jeszcze zapisanych produktów.",
    noSavedDishes: "Nie masz jeszcze zapisanych dań.",
    noSavedArticles: "Nie masz jeszcze zapisanych materiałów.",
    noResults: "Brak wyników. Spróbuj innej nazwy produktu lub dania.",
    startSearch:
      "Zacznij wpisywać nazwę, aby pobrać produkty z katalogu online.",
    loading: "Szukam w katalogu online...",
    unavailableTitle: "Katalog online jest chwilowo niedostępny",
    unavailableBody:
      "To nie jest pusta baza: katalog online chwilowo nie odpowiedział. Spróbuj ponownie.",
    retry: "Spróbuj ponownie",
    add100: "Dodaj 100",
    save: "Zapisz",
    apply: "Użyj",
    kcal: "kcal",
    ingredients: "składniki",
    community: "Społeczność",
    online: "Online",
    scanner: "Skaner",
    saving: "Zapisuję w chmurze...",
    confirmedAdd: "Dodano do bieżącego posiłku i potwierdzono w chmurze.",
    confirmedSave: "Zapisano w Twojej bibliotece i potwierdzono w chmurze.",
    confirmedApply: "Szablon użyty i potwierdzono w chmurze.",
    failedAdd: "Nie udało się dodać produktu.",
    failedSave: "Nie udało się zapisać produktu.",
    failedApply: "Nie udało się użyć szablonu.",
    sectionsAriaLabel: "Sekcje biblioteki jedzenia",
  },
  en: {
    libraryTitle: "Online catalog",
    libraryDescription:
      "Products come from the online catalog. If something is missing, add it to the shared database.",
    savedTitle: "Saved",
    savedDescription:
      "Favorite products, your reusable dishes, recipes, and saved materials in one place.",
    products: "Products",
    dishes: "Dishes",
    articles: "Articles",
    search: "Search online catalog",
    onlineProducts: "Products",
    readyMeals: "Ready meals",
    savedProducts: "Favorite products",
    builtInRecipes: "Recipes",
    savedDishes: "Your saved dishes",
    savedArticles: "Saved materials",
    myHubTitle: "My library",
    myHubDescription:
      "Everything you saved in one place: quick-add products, reusable dishes, and community materials.",
    openSection: "Open",
    noSavedProducts: "No saved products yet.",
    noSavedDishes: "No saved dishes yet.",
    noSavedArticles: "No saved materials yet.",
    noResults: "Nothing found. Try another product or dish name.",
    startSearch:
      "Start typing a name to load products from the online catalog.",
    loading: "Searching the online catalog...",
    unavailableTitle: "Online catalog is temporarily unavailable",
    unavailableBody:
      "This is not an empty database: the online catalog did not respond. Try again.",
    retry: "Try again",
    add100: "Add 100",
    save: "Save",
    apply: "Apply",
    kcal: "kcal",
    ingredients: "ingredients",
    community: "Community",
    online: "Online",
    scanner: "Scanner",
    saving: "Saving to cloud...",
    confirmedAdd: "Added to the current meal and confirmed in the cloud.",
    confirmedSave: "Saved to your library and confirmed in the cloud.",
    confirmedApply: "Template applied and confirmed in the cloud.",
    failedAdd: "Could not add the product.",
    failedSave: "Could not save the product.",
    failedApply: "Could not apply the template.",
    sectionsAriaLabel: "Nutrition library sections",
  },
} as const;

type NutritionLibraryCopy = (typeof copy)[keyof typeof copy];

const getNutritionLibraryCopy = (
  language: AppLanguage,
): NutritionLibraryCopy => {
  switch (language) {
    case "uk":
      return copy.uk;
    case "pl":
      return copy.pl;
    case "en":
    default:
      return copy.en;
  }
};

const normalizeSearchText = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim();

const productKey = (product: Product) =>
  product.barcode?.trim() ||
  `${product.name.trim().toLowerCase()}-${product.brand?.trim().toLowerCase() ?? ""}`;

const templateCalories = (template: MealTemplate) =>
  template.items.reduce(
    (sum, item) =>
      sum + item.product.nutrients.calories * (item.quantity / 100),
    0,
  );

const isReadyMeal = (product: Product) => {
  const foodGroup = product.facts?.foodGroup ?? product.category;

  return foodGroup === "homemade" || foodGroup === "restaurant";
};

const NutritionLibraryPanel = ({
  mealType,
  mode = "library",
}: NutritionLibraryPanelProps) => {
  const dispatch = useDispatch<AppDispatch>();
  const { appLanguage, t } = useLanguage();
  const labels = getNutritionLibraryCopy(appLanguage);
  const [publication, setPublication] = useState<MealTemplate | null>(null);
  const [activeTab, setActiveTab] = useState<InnerTab>("products");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const savedProducts = useSelector(selectSavedProducts);
  const meal = useSelector((state: RootState) => state.meal);
  const templates = useSelector(selectMealTemplates);
  const communityPosts = useSelector(
    (state: RootState) => state.community.posts,
  );
  const favoritePostIds = useSelector(
    (state: RootState) => state.community.favoritePostIds,
  );
  const preferences = useSelector((state: RootState) => ({
    dietStyle: state.profile.dietStyle,
    allergies: state.profile.allergies,
    excludedIngredients: state.profile.excludedIngredients,
    adaptiveMode: state.profile.adaptiveMode,
  }), shallowEqual);
  const normalizedQuery = normalizeSearchText(query);
  const normalizedLookupQuery = normalizeProductLookupQuery(query);
  const debouncedLookupQuery = normalizeProductLookupQuery(debouncedQuery);
  const shouldLookupOnlineProducts =
    mode === "library" && shouldRunOnlineProductLookup(debouncedLookupQuery);
  const [lookupOwner] = useState(captureRemoteStateOwner);
  const onlineProductsQuery = useQuery({
    queryKey: ["nutrition-library-products", lookupOwner.ownerUserId, lookupOwner.epoch, debouncedLookupQuery],
    queryFn: () => searchProducts(debouncedLookupQuery, lookupOwner),
    enabled: shouldLookupOnlineProducts && Boolean(lookupOwner.ownerUserId) && lookupOwner.isCurrent(),
    retry: 1,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });
  const {
    notice: mealActionNotice,
    runMealAction,
    retryMealAction,
    clearFeedback,
    isSavingAction,
  } = useMealActionFeedback({
    saving: {
      add: labels.saving,
      edit: labels.saving,
      delete: labels.saving,
      repeat: labels.saving,
      saveTemplate: labels.saving,
      applyTemplate: labels.saving,
      saveProduct: labels.saving,
    },
    confirmed: {
      add: labels.confirmedAdd,
      edit: labels.confirmedAdd,
      delete: labels.confirmedAdd,
      repeat: labels.confirmedApply,
      saveTemplate: labels.confirmedSave,
      applyTemplate: labels.confirmedApply,
      saveProduct: labels.confirmedSave,
    },
    failed: {
      add: labels.failedAdd,
      edit: labels.failedAdd,
      delete: labels.failedAdd,
      repeat: labels.failedApply,
      saveTemplate: labels.failedSave,
      applyTemplate: labels.failedApply,
      saveProduct: labels.failedSave,
    },
    retry: labels.retry,
  });
  const onlineProducts = onlineProductsQuery.data ?? [];
  const onlineLookupState = {
    isIdle:
      mode === "library" &&
      !shouldRunOnlineProductLookup(normalizedLookupQuery),
    isSearching:
      mode === "library" &&
      shouldRunOnlineProductLookup(normalizedLookupQuery) &&
      (normalizedLookupQuery !== debouncedLookupQuery ||
        onlineProductsQuery.isLoading ||
        onlineProductsQuery.isFetching),
    isError: shouldLookupOnlineProducts && onlineProductsQuery.isError,
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 250);

    return () => window.clearTimeout(timeoutId);
  }, [query]);

  const savedProductKeys = new Set(
    savedProducts.map((product) => productKey(product)),
  );

  const filterProduct = (product: Product) => {
    if (!productMatchesPreferences(product, preferences)) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    return normalizeSearchText(
      `${product.name} ${product.brand ?? ""} ${getProductDisplayName(product, appLanguage)}`,
    ).includes(normalizedQuery);
  };

  const filterRecipe = (recipe: Recipe) => {
    if (!recipeMatchesPreferences(recipe, preferences)) {
      return false;
    }

    if (!normalizedQuery) {
      return true;
    }

    return normalizeSearchText(
      `${recipe.title} ${recipe.description} ${recipe.ingredients
        .map((ingredient) =>
          getProductDisplayName(ingredient.product, appLanguage),
        )
        .join(" ")}`,
    ).includes(normalizedQuery);
  };

  const baseProducts = mode === "saved" ? savedProducts : onlineProducts;
  const visibleProducts = baseProducts
    .filter(filterProduct)
    .slice(0, mode === "saved" ? 12 : 18);
  const visibleReadyMeals =
    mode === "saved" ? [] : visibleProducts.filter(isReadyMeal);
  const visibleOnlineProducts =
    mode === "saved"
      ? visibleProducts
      : visibleProducts.filter((product) => !isReadyMeal(product));

  const visibleTemplates = templates
    .filter((template) => {
      if (mode === "library" && template.mealType !== mealType) {
        return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      return normalizeSearchText(
        `${template.name} ${template.items
          .map((item) => getProductDisplayName(item.product, appLanguage))
          .join(" ")}`,
      ).includes(normalizedQuery);
    })
    .slice(0, 10);

  const baseRecipes =
    mode === "saved"
      ? []
      : recipes.filter((recipe) => recipe.mealType === mealType).map((recipe) => ({
          ...recipe,
          ...getRecipeDisplayText(recipe, appLanguage),
        }));
  const visibleRecipes = baseRecipes.filter(filterRecipe).slice(0, 8);

  const favoriteIds = new Set(favoritePostIds);
  const visibleSavedPosts = communityPosts
    .filter((post) => favoriteIds.has(post.id) && post.status === "approved")
    .filter((post) =>
      normalizedQuery
        ? normalizeSearchText(
            `${post.title} ${post.body} ${post.ingredients.join(" ")}`,
          ).includes(normalizedQuery)
        : true,
    )
    .slice(0, 8);

  const productSections =
    mode === "saved"
      ? [
          {
            title: labels.savedProducts,
            products: visibleProducts,
            empty: labels.noSavedProducts,
          },
        ]
      : [
          {
            title: labels.readyMeals,
            products: visibleReadyMeals,
            empty: onlineLookupState.isIdle
              ? labels.startSearch
              : labels.noResults,
          },
          {
            title: labels.onlineProducts,
            products: visibleOnlineProducts,
            empty: onlineLookupState.isIdle
              ? labels.startSearch
              : labels.noResults,
          },
          {
            title: labels.savedProducts,
            products: savedProducts.filter(filterProduct).slice(0, 8),
            empty: labels.noSavedProducts,
          },
        ];

  const sectionTabs = [
    {
      id: "products",
      label: labels.products,
      icon: <Search size={16} />,
      badge: mode === "saved" ? savedProducts.length : onlineProducts.length,
    },
    {
      id: "dishes",
      label: labels.dishes,
      icon: <Utensils size={16} />,
      badge:
        mode === "saved" ? templates.length : templates.length + recipes.length,
    },
    {
      id: "articles",
      label: labels.articles,
      icon: <BookOpen size={16} />,
      badge: visibleSavedPosts.length,
    },
  ];
  const savedOverviewItems = [
    {
      id: "products" as const,
      title: labels.savedProducts,
      count: savedProducts.length,
      icon: <Star size={18} />,
    },
    {
      id: "dishes" as const,
      title: labels.savedDishes,
      count: templates.length,
      icon: <Utensils size={18} />,
    },
    {
      id: "articles" as const,
      title: labels.savedArticles,
      count: visibleSavedPosts.length,
      icon: <BookOpen size={18} />,
    },
  ];

  if (!lookupOwner.isCurrent()) return null;

  return (
    <SectionCard
      tone={mode === "saved" ? "premium" : "default"}
      title={mode === "saved" ? labels.savedTitle : labels.libraryTitle}
      description={
        mode === "saved" ? labels.savedDescription : labels.libraryDescription
      }
    >
      <Stack spacing={{ xs: 1.25, md: 2 }}>
        {mode === "saved" ? (
          <Box
            data-my-library-overview="true"
            sx={{
              p: { xs: 1.4, md: 1.8 },
              borderRadius: 1,
              border: LIBRARY_CARD_BORDER,
              bgcolor: "rgba(20, 184, 166, 0.08)",
            }}
          >
            <Stack spacing={1.4}>
              <Stack spacing={0.35}>
                <Typography
                  component="h3"
                  variant="subtitle1"
                  sx={{ fontWeight: 950 }}
                >
                  {labels.myHubTitle}
                </Typography>
                <Typography
                  color="text.secondary"
                  variant="body2"
                  sx={{ lineHeight: 1.55 }}
                >
                  {labels.myHubDescription}
                </Typography>
              </Stack>
              <Box
                sx={{
                  display: { xs: "flex", sm: "grid" },
                  gridTemplateColumns: {
                    sm: "repeat(3, minmax(0, 1fr))",
                  },
                  gap: 1,
                  overflowX: { xs: "auto", sm: "visible" },
                  scrollSnapType: { xs: MOBILE_LIBRARY_SNAP, sm: "none" },
                  mx: { xs: -1, sm: 0 },
                  px: { xs: 1, sm: 0 },
                }}
              >
                {savedOverviewItems.map((item) => (
                  <Paper
                    key={item.id}
                    component="button"
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    variant="outlined"
                    sx={{
                      p: 1.2,
                      minWidth: { xs: 150, sm: 0 },
                      borderRadius: 1,
                      scrollSnapAlign: { xs: "start", sm: "none" },
                      cursor: "pointer",
                      textAlign: "left",
                      bgcolor:
                        activeTab === item.id
                          ? "var(--sn-accent-soft)"
                          : LIBRARY_CARD_BACKGROUND,
                      borderColor:
                        activeTab === item.id
                          ? "var(--sn-border-strong)"
                          : "var(--sn-border-soft)",
                      "&:hover": { borderColor: "primary.main" },
                    }}
                  >
                    <Stack spacing={0.85}>
                      <Stack direction="row" spacing={0.8} alignItems="center">
                        <Box
                          sx={{
                            width: 32,
                            height: 32,
                            borderRadius: 1,
                            display: "grid",
                            placeItems: "center",
                            color: "#0f766e",
                            bgcolor: "rgba(20,184,166,0.12)",
                          }}
                        >
                          {item.icon}
                        </Box>
                        <Chip label={item.count} size="small" color="primary" />
                      </Stack>
                      <Typography sx={{ fontWeight: 900 }}>
                        {item.title}
                      </Typography>
                      <Typography color="text.secondary" variant="caption">
                        {labels.openSection}
                      </Typography>
                    </Stack>
                  </Paper>
                ))}
              </Box>
            </Stack>
          </Box>
        ) : null}

        <SectionTabs
          sections={sectionTabs}
          activeSection={activeTab}
          onChange={(sectionId) => setActiveTab(sectionId as InnerTab)}
          ariaLabel={labels.sectionsAriaLabel}
        />

        <TextField
          fullWidth
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={labels.search}
          size="small"
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Search size={18} />
              </InputAdornment>
            ),
          }}
        />

        {mealActionNotice ? (
          <Alert
            severity={mealActionNotice.severity}
            action={
              mealActionNotice.retryable ? (
                <Button
                  color="inherit"
                  size="small"
                  onClick={() => void retryMealAction()}
                  sx={{ textTransform: "none", fontWeight: 800 }}
                >
                  {labels.retry}
                </Button>
              ) : undefined
            }
            onClose={clearFeedback}
          >
            {mealActionNotice.text}
          </Alert>
        ) : null}

        {onlineLookupState.isSearching ? (
          <Stack direction="row" spacing={1} alignItems="center">
            <CircularProgress size={18} />
            <Typography color="text.secondary">{labels.loading}</Typography>
          </Stack>
        ) : null}

        {onlineLookupState.isError ? (
          <Alert
            severity="warning"
            action={
              <Button
                color="inherit"
                size="small"
                onClick={() => {
                  void onlineProductsQuery.refetch();
                }}
                sx={{ textTransform: "none", fontWeight: 800 }}
              >
                {labels.retry}
              </Button>
            }
          >
            <Stack spacing={0.5}>
              <Typography sx={{ fontWeight: 800 }}>
                {labels.unavailableTitle}
              </Typography>
              <Typography>{labels.unavailableBody}</Typography>
            </Stack>
          </Alert>
        ) : null}

        {activeTab === "products" ? (
          <Stack spacing={{ xs: 1.25, md: 2 }}>
            {productSections.map((section) =>
              section.products.length > 0 || section.empty ? (
                <Stack key={section.title} spacing={1.2}>
                  <SectionHeader title={section.title} />
                  {section.products.length === 0 ? (
                    <Typography color="text.secondary">
                      {section.empty}
                    </Typography>
                  ) : (
                    <Box
                      data-nutrition-library-mobile-product-rail="true"
                      sx={{
                        ...MOBILE_LIBRARY_RAIL,
                      }}
                    >
                      {section.products.map((product) => {
                        const displayName = getProductDisplayName(
                          product,
                          appLanguage,
                        );
                        const isSaved = savedProductKeys.has(
                          productKey(product),
                        );

                        return (
                          <Box
                            key={`${section.title}-${productKey(product)}`}
                            sx={{
                              p: 1.25,
                              minWidth: { xs: 230, sm: 0 },
                              borderRadius: 1,
                              border: LIBRARY_CARD_BORDER,
                              bgcolor: LIBRARY_CARD_BACKGROUND,
                              scrollSnapAlign: { xs: "start", sm: "none" },
                            }}
                          >
                            <Stack spacing={0.9}>
                              <Stack
                                direction="row"
                                spacing={0.75}
                                alignItems="flex-start"
                                justifyContent="space-between"
                              >
                                <Typography
                                  sx={{
                                    fontWeight: 900,
                                    overflowWrap: "anywhere",
                                  }}
                                >
                                  {displayName}
                                </Typography>
                                {isSaved ? (
                                  <Star
                                    size={16}
                                    fill="#65a30d"
                                    color="#65a30d"
                                  />
                                ) : null}
                              </Stack>
                              <Stack
                                direction="row"
                                spacing={0.75}
                                useFlexGap
                                flexWrap="wrap"
                              >
                                <Chip
                                  label={`${product.nutrients.calories.toFixed(0)} ${
                                    labels.kcal
                                  }`}
                                  size="small"
                                />
                                <Chip
                                  label={formatLibraryMacro(
                                    "protein",
                                    product.nutrients.protein,
                                    appLanguage,
                                    t("common.g"),
                                  )}
                                  size="small"
                                />
                                <Chip
                                  label={getProductSourceLabel(
                                    product.source,
                                    appLanguage,
                                  )}
                                  size="small"
                                />
                              </Stack>
                              <Stack
                                direction="row"
                                spacing={0.8}
                                useFlexGap
                                flexWrap="wrap"
                              >
                                <Button
                                  size="small"
                                  variant="contained"
                                  startIcon={<Plus size={15} />}
                                  onClick={() =>
                                    void runMealAction({
                                      actionId: `add-${productKey(product)}`,
                                      kind: "add",
                                      action: () =>
                                        addMealEntriesToCloud(dispatch, meal, [
                                          createMealEntryDraft({
                                            product,
                                            quantity: 100,
                                            mealType,
                                            origin: "manual",
                                          }),
                                        ]),
                                    })
                                  }
                                  disabled={isSavingAction(
                                    `add-${productKey(product)}`,
                                  )}
                                >
                                  {labels.add100} {product.unit}
                                </Button>
                                <Button
                                  size="small"
                                  variant="outlined"
                                  onClick={() =>
                                    void runMealAction({
                                      actionId: `save-${productKey(product)}`,
                                      kind: "saveProduct",
                                      action: () =>
                                        saveMealProductToCloud(
                                          dispatch,
                                          meal,
                                          product,
                                        ),
                                    })
                                  }
                                  disabled={
                                    isSaved ||
                                    isSavingAction(
                                      `save-${productKey(product)}`,
                                    )
                                  }
                                >
                                  {labels.save}
                                </Button>
                              </Stack>
                            </Stack>
                          </Box>
                        );
                      })}
                    </Box>
                  )}
                </Stack>
              ) : null,
            )}
          </Stack>
        ) : null}

        {activeTab === "dishes" ? (
          <Stack spacing={{ xs: 1.25, md: 2 }}>
            <Stack spacing={1.2}>
              <SectionHeader title={labels.savedDishes} />
              {visibleTemplates.length === 0 ? (
                <Typography color="text.secondary">
                  {labels.noSavedDishes}
                </Typography>
              ) : (
                <Box
                  data-nutrition-library-mobile-dish-rail="true"
                  sx={{
                    ...MOBILE_DISH_RAIL,
                  }}
                >
                  {visibleTemplates.map((template) => (
                    <Box
                      key={template.id}
                      sx={{
                        p: 1.35,
                        minWidth: { xs: 260, sm: 0 },
                        borderRadius: 1,
                        border: LIBRARY_CARD_BORDER,
                        bgcolor: LIBRARY_CARD_BACKGROUND,
                        scrollSnapAlign: { xs: "start", sm: "none" },
                      }}
                    >
                      <Stack spacing={1}>
                        <Typography sx={{ fontWeight: 900 }}>
                          {template.name}
                        </Typography>
                        <Stack
                          direction="row"
                          spacing={0.75}
                          useFlexGap
                          flexWrap="wrap"
                        >
                          <Chip
                            label={t(`mealType.${template.mealType}`)}
                            size="small"
                          />
                          <Chip
                            label={`${templateCalories(template).toFixed(0)} ${labels.kcal}`}
                            size="small"
                          />
                          <Chip
                            label={`${template.items.length} ${labels.ingredients}`}
                            size="small"
                          />
                        </Stack>
                        <Typography
                          color="text.secondary"
                          variant="body2"
                          sx={{ display: { xs: "none", sm: "block" } }}
                        >
                          {template.items
                            .map(
                              (item) =>
                                `${getProductDisplayName(item.product, appLanguage)} ${
                                  item.quantity
                                } ${item.product.unit}`,
                            )
                            .join(", ")}
                        </Typography>
                        <Button
                          variant="contained"
                          size="small"
                          onClick={() =>
                            void runMealAction({
                              actionId: `template-${template.id}`,
                              kind: "applyTemplate",
                              action: () =>
                                applyMealTemplateInCloud(
                                  dispatch,
                                  meal,
                                  template.id,
                                  createTemplateEntries(template),
                                ),
                            })
                          }
                          disabled={isSavingAction(`template-${template.id}`)}
                        >
                          {labels.apply}
                        </Button>
                        <Button startIcon={<Share2 size={17} />} onClick={() => setPublication(template)} sx={{ minHeight: 44 }}>{getCatalogRecipeCopy(appLanguage).share}</Button>
                      </Stack>
                    </Box>
                  ))}
                </Box>
              )}
            </Stack>

            {mode === "library" ? (
              <>
                <Divider />
                <Stack spacing={1.2}>
                  <SectionHeader title={labels.builtInRecipes} />
                  {visibleRecipes.length === 0 ? (
                    <Typography color="text.secondary">
                      {labels.noResults}
                    </Typography>
                  ) : (
                    <Box
                      data-nutrition-library-mobile-recipe-rail="true"
                      sx={{
                        ...MOBILE_DISH_RAIL,
                      }}
                    >
                      {visibleRecipes.map((recipe) => (
                        <Box
                          key={recipe.id}
                          sx={{
                            p: 1.35,
                            minWidth: { xs: 250, sm: 0 },
                            borderRadius: 1,
                            border: LIBRARY_CARD_BORDER,
                            bgcolor: LIBRARY_CARD_BACKGROUND,
                            scrollSnapAlign: { xs: "start", sm: "none" },
                          }}
                        >
                          <Stack spacing={1}>
                            <Typography sx={{ fontWeight: 900 }}>
                              {recipe.title}
                            </Typography>
                            <Typography
                              color="text.secondary"
                              variant="body2"
                              sx={{ display: { xs: "none", sm: "block" } }}
                            >
                              {recipe.description}
                            </Typography>
                            <Stack
                              direction="row"
                              spacing={0.75}
                              useFlexGap
                              flexWrap="wrap"
                            >
                              <Chip
                                label={`${recipe.calories.toFixed(0)} ${labels.kcal}`}
                                size="small"
                              />
                              <Chip
                                label={`${recipe.ingredients.length} ${labels.ingredients}`}
                                size="small"
                              />
                            </Stack>
                          </Stack>
                        </Box>
                      ))}
                    </Box>
                  )}
                </Stack>
              </>
            ) : null}
          </Stack>
        ) : null}

        {activeTab === "articles" ? (
          <Stack spacing={1.2}>
            <SectionHeader title={labels.savedArticles} />
            {visibleSavedPosts.length === 0 ? (
              <Typography color="text.secondary">
                {labels.noSavedArticles}
              </Typography>
            ) : (
              <Box
                data-nutrition-library-mobile-article-rail="true"
                sx={{
                  ...MOBILE_DISH_RAIL,
                }}
              >
                {visibleSavedPosts.map((post) => (
                  <Box
                    key={post.id}
                    sx={{
                      p: 1.35,
                      minWidth: { xs: 250, sm: 0 },
                      borderRadius: 1,
                      border: LIBRARY_CARD_BORDER,
                      bgcolor: LIBRARY_CARD_BACKGROUND,
                      scrollSnapAlign: { xs: "start", sm: "none" },
                    }}
                  >
                    <Stack spacing={1}>
                      <Stack
                        direction="row"
                        spacing={0.75}
                        useFlexGap
                        flexWrap="wrap"
                      >
                        <Chip label={labels.community} size="small" />
                        <Chip label={post.type} size="small" />
                      </Stack>
                      <Typography sx={{ fontWeight: 900 }}>
                        {post.title}
                      </Typography>
                      <Typography
                        color="text.secondary"
                        variant="body2"
                        sx={{ display: { xs: "none", sm: "block" } }}
                      >
                        {post.body}
                      </Typography>
                    </Stack>
                  </Box>
                ))}
              </Box>
            )}
          </Stack>
        ) : null}
      </Stack>
      {publication && <Suspense fallback={<CircularProgress size={24} />}><RecipePublicationDialog template={publication} onClose={() => setPublication(null)} /></Suspense>}
    </SectionCard>
  );
};

export default NutritionLibraryPanel;
