import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { shallowEqual, useDispatch, useSelector } from "react-redux";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  selectFavoriteProductIds,
  selectPersonalBarcodeProducts,
  selectRecentProducts,
  selectSavedProducts,
} from "./selectors";
import { searchProducts } from "../../shared/api/products";
import type { MealType } from "@domain/meal/types";
import type { Product } from "@domain/products/types";
import type { AppDispatch, RootState } from "../../app/store";
import { useLanguage } from "../../shared/language";
import type { AppLanguage } from "../../shared/types/i18n";
import {
  getProductDisplayName,
  getProductSourceLabel,
} from "@domain/products/productDisplay";
import { productMatchesPreferences } from "@domain/user/preferences";
import {
  formatProductPortion,
  getProductPortionPresets,
} from "@domain/products/productPortions";
import { getNutrientLabel } from "@domain/meal/nutrients";
import { selectInputValue } from "../../shared/lib/inputSelection";
import { getProductSuggestions } from "./productSuggestionModel";
import { addMealEntriesToCloud } from "./mealCloudSync";
import { createMealEntryDraft } from "./mealSaveModel";
import {
  createQuickMealComposerRow,
  buildQuickMealEntryDrafts,
  createInitialQuickMealSaveState,
  hasValidComposerMealRows,
  resolveQuickMealSaveNotice,
  type QuickMealComposerRow,
} from "./quickMealComposerModel";
import type { MealEntry } from "@domain/meal/types";
import { captureRemoteStateOwner } from "@shared/lib/remoteStateCache";

const CatalogContributionCard = lazy(() =>
  import("@features/platform/CatalogContributionCard").then((module) => ({
    default: module.CatalogContributionCard,
  }))
);

const formatSummaryMacro = (
  label: string,
  value: number,
  gramLabel: string
) => `${label} ${value.toFixed(1)} ${gramLabel}`;

interface Props {
  mealType: MealType;
}

interface ComposerSaveAttempt {
  entries: MealEntry[];
  rows: QuickMealComposerRow[];
  mealType: MealType;
}

const composerStatusCopy = {
  uk: {
    unavailable:
      "Онлайн-підбір інгредієнтів тимчасово недоступний. Це не порожня база — каталог тимчасово не відповів.",
    retry: "Спробувати ще раз",
    noOptions: "Почніть писати назву продукту",
    searching: "Шукаю в онлайн-каталозі...",
    onlineHint: "Пишіть назву — варіанти підтягнуться з онлайн-каталогу та зовнішніх баз.",
    noMatch: "Не знайшли. Спробуйте іншу назву або додайте продукт у спільну базу нижче.",
    googleSearch: "Шукати в Google",
    addMissing: "Додати продукт в онлайн-базу",
    closeContribution: "Сховати форму",
    inlineSuggestions: "Варіанти з бази",
    choose: "Обрати",
    savingMeal: "Зберігаю прийом їжі в хмару...",
    mealSaved:
      "Додано до поточного прийому їжі та підтверджено хмарою. Позицій: {count}.",
    mealSaveFailed: "Не вдалося зберегти прийом їжі в хмару.",
    retryMealSave: "Повторити збереження",
  },
  pl: {
    unavailable:
      "Dobór składników online jest chwilowo niedostępny. To nie pusta baza — katalog chwilowo nie odpowiedział.",
    retry: "Spróbuj ponownie",
    noOptions: "Zacznij wpisywać nazwę produktu",
    searching: "Szukam w katalogu online...",
    onlineHint: "Wpisuj nazwę — propozycje przyjdą z katalogu online i baz zewnętrznych.",
    noMatch: "Nie znaleziono. Spróbuj innej nazwy albo dodaj produkt do wspólnej bazy niżej.",
    googleSearch: "Szukaj w Google",
    addMissing: "Dodaj produkt do bazy online",
    closeContribution: "Ukryj formularz",
    inlineSuggestions: "Propozycje z bazy",
    choose: "Wybierz",
    savingMeal: "Zapisuję posiłek w chmurze...",
    mealSaved:
      "Dodano do bieżącego posiłku i potwierdzono w chmurze. Pozycji: {count}.",
    mealSaveFailed: "Nie udało się zapisać posiłku w chmurze.",
    retryMealSave: "Ponów zapis",
  },
  en: {
    unavailable:
      "Online ingredient lookup is temporarily unavailable. This is not an empty database — the catalog did not respond.",
    retry: "Try again",
    noOptions: "Start typing a product name",
    searching: "Searching the online catalog...",
    onlineHint: "Type a name — suggestions come from the online catalog and external databases.",
    noMatch: "No match yet. Try another name or add the product to the shared database below.",
    googleSearch: "Search Google",
    addMissing: "Add product to online database",
    closeContribution: "Hide form",
    inlineSuggestions: "Database suggestions",
    choose: "Choose",
    savingMeal: "Saving meal to cloud...",
    mealSaved:
      "Added to the current meal and confirmed in the cloud. Items: {count}.",
    mealSaveFailed: "Could not save the meal to cloud.",
    retryMealSave: "Retry save",
  },
} as const;

type ComposerStatusCopy = (typeof composerStatusCopy)[keyof typeof composerStatusCopy];

const QUICK_MEAL_TEXT_SECONDARY = "text.secondary";
const COMMON_KCAL_KEY = "common.kcal";

const getComposerStatusCopy = (language: AppLanguage): ComposerStatusCopy => {
  switch (language) {
    case "uk":
      return composerStatusCopy.uk;
    case "pl":
      return composerStatusCopy.pl;
    case "en":
    default:
      return composerStatusCopy.en;
  }
};

export const QuickMealComposer = ({ mealType }: Props) => {
  const [owner] = useState(captureRemoteStateOwner);
  const mounted = useRef(false);
  const inFlight = useRef(false);
  const retryAttempt = useRef<ComposerSaveAttempt | null>(null);
  const entryIntents = useRef(new Map<string, MealEntry>());
  const dispatch = useDispatch<AppDispatch>();
  const { appLanguage, t } = useLanguage();
  const copy = getComposerStatusCopy(appLanguage);
  const favorites = useSelector(selectFavoriteProductIds);
  const savedProducts = useSelector(selectSavedProducts);
  const recentProducts = useSelector(selectRecentProducts);
  const personalBarcodeProducts = useSelector(selectPersonalBarcodeProducts);
  const meal = useSelector((state: RootState) => state.meal);
  const preferences = useSelector((state: RootState) => ({
    dietStyle: state.profile.dietStyle,
    allergies: state.profile.allergies,
    excludedIngredients: state.profile.excludedIngredients,
    adaptiveMode: state.profile.adaptiveMode,
  }), shallowEqual);
  const [rows, setRows] = useState<QuickMealComposerRow[]>(() => [
    createQuickMealComposerRow(),
  ]);
  const [activeRowId, setActiveRowId] = useState<string | null>(null);
  const [debouncedSearchText, setDebouncedSearchText] = useState("");
  const [contributionOpen, setContributionOpen] = useState(false);
  const [saveState, setSaveState] = useState(() =>
    createInitialQuickMealSaveState()
  );
  const workingRows = useRef(rows);
  const currentMealType = useRef(mealType);
  useLayoutEffect(() => { workingRows.current = rows; currentMealType.current = mealType; }, [rows, mealType]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const isCurrentView = useCallback(() => mounted.current && Boolean(owner.ownerUserId) && owner.isCurrent(), [owner]);
  const activeRow = rows.find((row) => row.id === activeRowId) ?? rows[0] ?? null;
  const activeSearchText = activeRow?.productQuery.trim() ?? "";
  const shouldLookupProducts = debouncedSearchText.trim().length >= 2;
  const productsQuery = useQuery({
    queryKey: ["composer-products", owner.ownerUserId, owner.epoch, debouncedSearchText],
    queryFn: () => searchProducts(debouncedSearchText, owner),
    enabled: shouldLookupProducts && Boolean(owner.ownerUserId) && owner.isCurrent(),
    retry: 1,
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  });
  const lookupFailed = shouldLookupProducts && productsQuery.isError;
  const availableProducts = useMemo(
    () =>
      getProductSuggestions({
        query: activeSearchText,
        onlineProducts: productsQuery.data ?? [],
        savedProducts,
        recentProducts,
        personalBarcodeProducts,
        limit: 12,
      }).filter((product) => productMatchesPreferences(product, preferences)),
    [
      activeSearchText,
      personalBarcodeProducts,
      preferences,
      productsQuery.data,
      recentProducts,
      savedProducts,
    ]
  );
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setDebouncedSearchText(activeSearchText.trim());
    }, 220);

    return () => window.clearTimeout(timeoutId);
  }, [activeSearchText]);

  const totals = rows.reduce(
    (accumulator, row) => {
      const product = row.product;
      if (!product) return accumulator;

      const quantity = typeof row.quantity === "string" ? 0 : row.quantity;
      const factor = quantity / 100;
      accumulator.calories += product.nutrients.calories * factor;
      accumulator.protein += product.nutrients.protein * factor;
      accumulator.fat += product.nutrients.fat * factor;
      accumulator.carbs += product.nutrients.carbs * factor;
      return accumulator;
    },
    { calories: 0, protein: 0, fat: 0, carbs: 0 }
  );

  const updateRow = (id: string, patch: Partial<QuickMealComposerRow>) => {
    setRows((currentRows) =>
      currentRows.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  };

  const removeRow = (id: string) => {
    setRows((currentRows) => currentRows.filter((row) => row.id !== id));
  };

  const addRow = () => {
    const nextRow = createQuickMealComposerRow();
    setRows((currentRows) => [...currentRows, nextRow]);
    setActiveRowId(nextRow.id);
  };

  const saveEntries = useCallback(async (attempt: ComposerSaveAttempt) => {
    if (attempt.entries.length === 0 || inFlight.current || !isCurrentView()) {
      return;
    }

    const { entries } = attempt;
    inFlight.current = true;
    retryAttempt.current = attempt;
    setSaveState({ status: "saving", entries });

    try {
      await addMealEntriesToCloud(dispatch, meal, entries);
      if (!isCurrentView()) return;
      retryAttempt.current = null;
      for (const row of attempt.rows) entryIntents.current.delete(row.id);
      // Remove only submitted, unchanged rows; later edits and unfinished rows stay.
      const remaining = currentMealType.current === attempt.mealType
        ? workingRows.current.filter((row) => !attempt.rows.includes(row))
        : workingRows.current;
      const nextRows = remaining.length ? remaining : [createQuickMealComposerRow()];
      setRows(nextRows);
      setActiveRowId((current) => nextRows.some((row) => row.id === current) ? current : nextRows[0]?.id ?? null);
      setSaveState({ status: "saved", entryCount: entries.length });
    } catch {
      if (!isCurrentView()) return;
      setSaveState({
        status: "failed",
        entries,
        message: copy.mealSaveFailed,
      });
    } finally {
      inFlight.current = false;
    }
  }, [copy.mealSaveFailed, dispatch, isCurrentView, meal]);

  const handleSaveMeal = async () => {
    if (!isCurrentView() || inFlight.current) return;
    const previous = retryAttempt.current;
    if (previous?.mealType === mealType && previous.rows.every((row) => rows.includes(row)) &&
      rows.filter((row) => row.product && typeof row.quantity === "number" && row.quantity > 0).length === previous.rows.length) {
      await saveEntries(previous); return;
    }
    const submittedRows = rows.filter((row) => row.product && typeof row.quantity === "number" && row.quantity > 0);
    const entries = buildQuickMealEntryDrafts(submittedRows, mealType, (input, rowId) => {
      const previousEntry = entryIntents.current.get(rowId);
      const entry = previousEntry ? { ...previousEntry, ...input } : createMealEntryDraft(input);
      entryIntents.current.set(rowId, entry);
      return entry;
    });

    await saveEntries({ entries, rows: submittedRows, mealType });
  };

  const hasValidMealRows = hasValidComposerMealRows(rows);
  const saveNotice = resolveQuickMealSaveNotice(saveState, {
    saving: copy.savingMeal,
    saved: copy.mealSaved,
    failed: copy.mealSaveFailed,
    retry: copy.retryMealSave,
  });
  const hasOnlineLookupResult = (productsQuery.data ?? []).length > 0;
  const canOfferContribution =
    activeSearchText.length >= 3 &&
    !productsQuery.isFetching &&
    !lookupFailed &&
    !hasOnlineLookupResult &&
    availableProducts.length === 0;
  const googleSearchUrl =
    activeSearchText.length >= 3
      ? `https://www.google.com/search?q=${encodeURIComponent(
          `${activeSearchText} nutrition facts calories protein`
        )}`
      : "#";

  const getProductLabel = (product: Product) => {
    const name = getProductDisplayName(product, appLanguage);
    const brand = product.brand?.trim();

    return brand && !name.toLowerCase().includes(brand.toLowerCase())
      ? `${brand} ${name}`
      : name;
  };

  const selectProductForRow = (rowId: string, product: Product) => {
    updateRow(rowId, {
      product,
      productQuery: getProductLabel(product),
    });
  };

  if (!owner.isCurrent()) return null;

  return (
    <Paper
      elevation={0}
      sx={{
        p: { xs: 2, md: 3 },
        borderRadius: 1,
        border: "1px solid var(--sn-border-soft)",
        backgroundColor: "var(--sn-surface-glass)",
      }}
    >
      <Stack spacing={2}>
        <Typography component="h2" variant="h6" sx={{ fontWeight: 800 }}>
          {t("composer.title")}
        </Typography>
        <Typography color={QUICK_MEAL_TEXT_SECONDARY}>{t("composer.subtitle")}</Typography>

        {lookupFailed ? (
          <Alert
            severity="warning"
            action={
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <Button
                  color="inherit"
                  size="small"
                  onClick={() => {
                    void productsQuery.refetch();
                  }}
                  sx={{ textTransform: "none", fontWeight: 800 }}
                >
                  {copy.retry}
                </Button>
                {activeSearchText.length >= 3 ? (
                  <Button
                    color="inherit"
                    component="a"
                    href={googleSearchUrl}
                    rel="noreferrer"
                    size="small"
                    target="_blank"
                    sx={{ textTransform: "none", fontWeight: 800 }}
                  >
                    {copy.googleSearch}
                  </Button>
                ) : null}
              </Stack>
            }
          >
            {copy.unavailable}
          </Alert>
        ) : null}

        {saveNotice ? (
          <Alert
            severity={saveNotice.severity}
            action={
              saveState.status === "failed" ? (
                <Button
                  color="inherit"
                  size="small"
                  onClick={() => { if (retryAttempt.current) void saveEntries(retryAttempt.current); }}
                  sx={{ textTransform: "none", fontWeight: 900 }}
                >
                  {copy.retryMealSave}
                </Button>
              ) : undefined
            }
            onClose={
              saveState.status === "saving"
                ? undefined
                : () => setSaveState(createInitialQuickMealSaveState())
            }
          >
            {saveNotice.text}
          </Alert>
        ) : null}

        {rows.map((row, index) => {
          const selectedProduct = row.product;
          const portionPresets = getProductPortionPresets(selectedProduct?.unit ?? "g");
          const isActiveRow = activeRow?.id === row.id;
          const rowQuery = row.productQuery.trim();
          const rowOptions = isActiveRow ? availableProducts : [];
          const noOptionsText = lookupFailed
            ? copy.unavailable
            : productsQuery.isFetching
              ? copy.searching
              : rowQuery.length >= 2
                ? copy.noMatch
                : copy.noOptions;
          const helperText = lookupFailed
            ? copy.unavailable
            : selectedProduct
              ? `${getProductSourceLabel(selectedProduct.source, appLanguage)} • ${Math.round(
                  selectedProduct.nutrients.calories
                )} ${t(COMMON_KCAL_KEY)} / 100 ${selectedProduct.unit}`
              : copy.onlineHint;

          return (
            <Paper
              key={row.id}
              variant="outlined"
              sx={{
                p: { xs: 1.25, md: 1.5 },
                borderRadius: 1,
                borderColor: isActiveRow ? "primary.main" : "var(--sn-border-soft)",
                bgcolor: isActiveRow ? "var(--sn-accent-soft)" : "var(--sn-surface-elevated)",
              }}
            >
              <Stack spacing={1.25}>
                <Stack
                  direction={{ xs: "column", md: "row" }}
                  spacing={1.5}
                  alignItems={{ xs: "stretch", md: "center" }}
                >
                  <Autocomplete
                    fullWidth
                    autoHighlight
                    clearOnBlur={false}
                    freeSolo
                    handleHomeEndKeys
                    loading={shouldLookupProducts && productsQuery.isFetching}
                    openOnFocus
                    options={rowOptions}
                    selectOnFocus
                    noOptionsText={noOptionsText}
                    value={selectedProduct}
                    inputValue={row.productQuery}
                    filterOptions={(options) => options}
                    getOptionLabel={(product) =>
                      typeof product === "string" ? product : getProductLabel(product)
                    }
                    isOptionEqualToValue={(option, value) =>
                      typeof value !== "string" && option.id === value.id
                    }
                    onOpen={() => setActiveRowId(row.id)}
                    onInputChange={(_, value, reason) => {
                      setActiveRowId(row.id);
                      if (reason === "input" || reason === "clear") {
                        setContributionOpen(false);
                      }
                      updateRow(row.id, {
                        productQuery: value,
                        product:
                          reason === "clear" || reason === "input" || value.trim() === ""
                            ? null
                            : row.product,
                      });
                    }}
                    onChange={(_, product) => {
                      setActiveRowId(row.id);
                      updateRow(row.id, {
                        product: typeof product === "string" ? null : product,
                        productQuery:
                          typeof product === "string"
                            ? product
                            : product
                              ? getProductLabel(product)
                              : "",
                      });
                    }}
                    slotProps={{
                      popper: { sx: { zIndex: 1700 } },
                      paper: {
                        sx: {
                          borderRadius: 1,
                          boxShadow: "0 18px 48px rgba(15, 23, 42, 0.18)",
                        },
                      },
                    }}
                    renderOption={(props, product) => {
                      const isFavorited = favorites.has(
                        product.barcode?.trim() ||
                        `${product.name.trim().toLowerCase()}-${product.brand?.trim().toLowerCase() ?? ""}`
                      );

                      return (
                        <li {...props} key={product.barcode?.trim() || product.id}>
                          {isFavorited ? "⭐ " : ""}
                          {getProductLabel(product)}
                        </li>
                      );
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label={`${t("composer.ingredient")} ${index + 1}`}
                        placeholder={t("productSearch.placeholder")}
                        autoComplete="off"
                        helperText={helperText}
                        inputProps={{
                          ...params.inputProps,
                          inputMode: "search",
                          enterKeyHint: "search",
                        }}
                        onFocus={() => setActiveRowId(row.id)}
                        InputProps={{
                          ...params.InputProps,
                          endAdornment: (
                            <>
                              {productsQuery.isFetching ? (
                                <CircularProgress color="inherit" size={18} />
                              ) : null}
                              {params.InputProps.endAdornment}
                            </>
                          ),
                        }}
                      />
                    )}
                  />

                  <TextField
                    type="text"
                    label={t("composer.quantity")}
                    value={row.quantity}
                    slotProps={{
                      htmlInput: { inputMode: "decimal", enterKeyHint: "done" },
                    }}
                    onFocus={(event) => selectInputValue(event.target)}
                    onClick={(event) => selectInputValue(event.currentTarget)}
                    onChange={(event) => {
                      const value = event.target.value;
                      const parsedValue = Number(value);
                      updateRow(row.id, {
                        quantity:
                          value === "" || !Number.isFinite(parsedValue)
                            ? ""
                            : Math.max(0, parsedValue),
                      });
                    }}
                    sx={{ minWidth: { md: 140 } }}
                  />

                  <Stack
                    direction="row"
                    spacing={0.75}
                    useFlexGap
                    flexWrap="wrap"
                    sx={{ minWidth: { md: 220 } }}
                  >
                    {portionPresets.map((preset) => (
                      <Button
                        key={preset}
                        size="small"
                        variant={row.quantity === preset ? "contained" : "outlined"}
                        onClick={() => updateRow(row.id, { quantity: preset })}
                        sx={{ minWidth: 48 }}
                      >
                        {formatProductPortion(preset, selectedProduct?.unit ?? "g")}
                      </Button>
                    ))}
                  </Stack>

                  <Button
                    color="error"
                    onClick={() => removeRow(row.id)}
                    disabled={rows.length === 1}
                    sx={{ alignSelf: { xs: "flex-end", md: "center" } }}
                  >
                    {t("composer.remove")}
                  </Button>
                </Stack>

                {isActiveRow && rowQuery.length >= 2 && rowOptions.length > 0 ? (
                  <Stack spacing={1}>
                    <Typography variant="body2" sx={{ fontWeight: 800 }}>
                      {copy.inlineSuggestions}
                    </Typography>
                    <Box
                      sx={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(auto-fit, minmax(min(100%, 210px), 1fr))",
                        gap: 0.8,
                      }}
                    >
                      {rowOptions.slice(0, 8).map((product) => (
                        <Button
                          key={product.barcode?.trim() || product.id}
                          variant="outlined"
                          onClick={() => selectProductForRow(row.id, product)}
                          sx={{
                            justifyContent: "flex-start",
                            textAlign: "left",
                            minHeight: 56,
                            px: 1.2,
                            textTransform: "none",
                          }}
                        >
                          <Stack spacing={0.3} sx={{ minWidth: 0 }}>
                            <Typography
                              variant="body2"
                              sx={{ fontWeight: 900, overflowWrap: "anywhere" }}
                            >
                              {getProductLabel(product)}
                            </Typography>
                            <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap">
                              <Chip
                                size="small"
                                label={`${Math.round(product.nutrients.calories)} ${t(
                                  COMMON_KCAL_KEY
                                )}`}
                              />
                              <Chip
                                size="small"
                                label={getProductSourceLabel(product.source, appLanguage)}
                                variant="outlined"
                              />
                            </Stack>
                          </Stack>
                        </Button>
                      ))}
                    </Box>
                  </Stack>
                ) : null}
              </Stack>
            </Paper>
          );
        })}

        {canOfferContribution ? (
          <Alert
            severity="info"
            action={
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
                <Button
                  color="inherit"
                  component="a"
                  href={googleSearchUrl}
                  rel="noreferrer"
                  size="small"
                  target="_blank"
                  sx={{ textTransform: "none", fontWeight: 900 }}
                >
                  {copy.googleSearch}
                </Button>
                <Button
                  color="inherit"
                  size="small"
                  onClick={() => setContributionOpen((current) => !current)}
                  sx={{ textTransform: "none", fontWeight: 900 }}
                >
                  {contributionOpen ? copy.closeContribution : copy.addMissing}
                </Button>
              </Stack>
            }
          >
            {copy.noMatch}
          </Alert>
        ) : null}

        <Collapse in={contributionOpen && canOfferContribution} timeout="auto" unmountOnExit>
          <Suspense fallback={<CircularProgress size={24} />}>
            <CatalogContributionCard key={activeSearchText} compact initialName={activeSearchText} />
          </Suspense>
        </Collapse>

        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
          <Button variant="outlined" onClick={addRow}>
            {t("composer.addRow")}
          </Button>
          <Button
            variant="contained"
            onClick={() => void handleSaveMeal()}
            disabled={!hasValidMealRows || saveState.status === "saving"}
          >
            {saveState.status === "saving" ? copy.savingMeal : t("composer.saveMeal")}
          </Button>
        </Stack>

        <Typography color={QUICK_MEAL_TEXT_SECONDARY}>
          {t("composer.summary")}: {totals.calories.toFixed(0)} {t(COMMON_KCAL_KEY)} -{" "}
          {formatSummaryMacro(
            getNutrientLabel("protein", appLanguage),
            totals.protein,
            t("common.g")
          )}{" "}
          - {formatSummaryMacro(getNutrientLabel("fat", appLanguage), totals.fat, t("common.g"))} -{" "}
          {formatSummaryMacro(getNutrientLabel("carbs", appLanguage), totals.carbs, t("common.g"))}
        </Typography>
      </Stack>
    </Paper>
  );
};
