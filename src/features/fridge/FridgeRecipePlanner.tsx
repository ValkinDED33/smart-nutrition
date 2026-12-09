import {
  startTransition,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import type { AppDispatch, RootState } from "../../app/store";
import type { MealType } from "@domain/meal/types";
import type { Product } from "@domain/products/types";
import { getProductDisplayName } from "@domain/products/productDisplay";
import { selectInputValue } from "../../shared/lib/inputSelection";
import { useLanguage } from "../../shared/language";
import { searchProducts } from "../../shared/api/products";
import { recipes } from "@domain/meal/recipes";
import { recipeMatchesPreferences } from "@domain/user/preferences";
import { getFridgeRecipeSuggestions } from "./fridgeRecipeModel";
import { addMealEntriesToCloud } from "../meal/mealCloudSync";
import { selectSavedProducts } from "../meal/selectors";
import {
  consumeFridgeItemsInCloud,
  removeFridgeItemFromCloud,
  updateFridgeItemQuantityInCloud,
  upsertFridgeItemInCloud,
} from "./fridgeCloudSync";

const MOBILE_FRIDGE_RAIL = {
  display: { xs: "flex", md: "block" },
  overflowX: { xs: "auto", md: "visible" },
  scrollSnapType: { xs: "x proximity", md: "none" },
  mx: { xs: -1, md: 0 },
  px: { xs: 1, md: 0 },
  pb: { xs: 0.5, md: 0 },
};

const fridgeCopy = {
  uk: {
    title: "Що є в холодильнику",
    subtitle:
      "Рецепти з наявними інгредієнтами та з урахуванням ваших харчових уподобань.",
    search: "Додати продукт у холодильник",
    searchHint: "Почніть вводити назву продукту",
    quickAdd: "Швидке додавання",
    selected: "У холодильнику зараз",
    selectedEmpty: "Поки що порожньо. Додайте хоча б 2-3 інгредієнти.",
    quantity: "Кількість",
    suggestions: "Що можна приготувати",
    noSuggestions:
      "Немає рецептів зі збігами для цього прийому їжі та ваших харчових уподобань.",
    fromLibrary: "База",
    coverage: "Збіг інгредієнтів",
    missing: "Ще потрібні",
    cookNow: "Додати як прийом їжі",
    remove: "Видалити",
    saveFailed: "Не вдалося зберегти холодильник. Спробуйте ще раз.",
    mealSaveFailed: "Не вдалося додати рецепт у щоденник. Спробуйте ще раз.",
    addedToFridge: "Продукт додано в холодильник.",
    quantityUpdated: "Кількість оновлено.",
    removedFromFridge: "Продукт видалено з холодильника.",
    mealAdded: "Рецепт додано в щоденник, холодильник оновлено.",
    mealAddedFridgeFailed:
      "Рецепт додано в щоденник, але холодильник не оновився. Повторіть зміну складу вручну.",
  },
  pl: {
    title: "Co jest w lodówce",
    subtitle:
      "Przepisy z posiadanymi składnikami, z uwzględnieniem preferencji żywieniowych.",
    search: "Dodaj produkt do lodówki",
    searchHint: "Zacznij wpisywać nazwę produktu",
    quickAdd: "Szybkie dodawanie",
    selected: "Aktualnie w lodówce",
    selectedEmpty: "Na razie pusto. Dodaj choć 2-3 składniki.",
    quantity: "Ilość",
    suggestions: "Co możesz ugotować",
    noSuggestions:
      "Brak dopasowanych przepisów dla tego posiłku i Twoich preferencji żywieniowych.",
    fromLibrary: "Baza",
    coverage: "Zgodność składników",
    missing: "Brakuje jeszcze",
    cookNow: "Dodaj jako posiłek",
    remove: "Usuń",
    saveFailed: "Nie udało się zapisać lodówki. Spróbuj ponownie.",
    mealSaveFailed:
      "Nie udało się dodać przepisu do dziennika. Spróbuj ponownie.",
    addedToFridge: "Produkt dodany do lodówki.",
    quantityUpdated: "Ilość zaktualizowana.",
    removedFromFridge: "Produkt usunięty z lodówki.",
    mealAdded: "Przepis dodany do dziennika, lodówka zaktualizowana.",
    mealAddedFridgeFailed:
      "Przepis dodany do dziennika, ale lodówka nie została zaktualizowana. Popraw stan ręcznie.",
  },
  en: {
    title: "What is in the fridge",
    subtitle:
      "Recipes using ingredients you have, filtered by your food preferences.",
    search: "Add product to fridge",
    searchHint: "Start typing a product name",
    quickAdd: "Quick add",
    selected: "Currently in the fridge",
    selectedEmpty: "Add at least 2-3 ingredients to get recipe matches.",
    quantity: "Quantity",
    suggestions: "What you can cook",
    noSuggestions:
      "No matching recipes for this meal and your food preferences.",
    fromLibrary: "Library",
    coverage: "Ingredient match",
    missing: "Still needed",
    cookNow: "Add as meal",
    remove: "Remove",
    saveFailed: "Could not save the fridge. Please try again.",
    mealSaveFailed: "Could not add the recipe to the diary. Please try again.",
    addedToFridge: "Product added to the fridge.",
    quantityUpdated: "Quantity updated.",
    removedFromFridge: "Product removed from the fridge.",
    mealAdded: "Recipe added to the diary and fridge updated.",
    mealAddedFridgeFailed:
      "Recipe was added to the diary, but the fridge was not updated. Adjust the fridge manually.",
  },
} as const;

interface Props {
  mealType: MealType;
}

export const FridgeRecipePlanner = ({ mealType }: Props) => {
  const dispatch = useDispatch<AppDispatch>();
  const meal = useSelector((state: RootState) => state.meal);
  const fridge = useSelector((state: RootState) => state.fridge);
  const fridgeItems = useSelector((state: RootState) => state.fridge.items);
  const savedProducts = useSelector(selectSavedProducts);
  const preferences = useSelector((state: RootState) => state.profile);
  const { appLanguage } = useLanguage();
  const copy =
    appLanguage === "uk"
      ? fridgeCopy.uk
      : appLanguage === "pl"
        ? fridgeCopy.pl
        : fridgeCopy.en;
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Product[]>([]);
  const [mealSaveError, setMealSaveError] = useState<string | null>(null);
  const [mealSaveNotice, setMealSaveNotice] = useState<string | null>(null);
  const [fridgeSaveError, setFridgeSaveError] = useState<string | null>(null);
  const [fridgeSaveNotice, setFridgeSaveNotice] = useState<string | null>(null);
  const [savingFridgeAction, setSavingFridgeAction] = useState<string | null>(
    null,
  );
  const [quantityDrafts, setQuantityDrafts] = useState<Record<string, string>>(
    {},
  );
  const recipeEntrySequenceRef = useRef(0);
  const deferredQuery = useDeferredValue(query);

  useEffect(() => {
    let active = true;

    if (!deferredQuery.trim()) {
      startTransition(() => {
        setResults([]);
      });

      return () => {
        active = false;
      };
    }

    void searchProducts(deferredQuery)
      .then((items) => {
        if (!active) {
          return;
        }

        startTransition(() => {
          setResults(items.slice(0, 8));
        });
      })
      .catch(() => {
        if (active) {
          startTransition(() => {
            setResults([]);
          });
        }
      });

    return () => {
      active = false;
    };
  }, [deferredQuery]);

  const displayedResults = deferredQuery.trim() ? results : [];
  const suggestions = useMemo(
    () => getFridgeRecipeSuggestions(fridgeItems, mealType, preferences, appLanguage),
    [fridgeItems, mealType, preferences, appLanguage],
  );

  const createRecipeEntryId = () => {
    recipeEntrySequenceRef.current += 1;

    return (
      globalThis.crypto?.randomUUID?.() ??
      `fridge-recipe-entry-${recipeEntrySequenceRef.current}`
    );
  };

  const handleCookRecipe = async (recipeId: string) => {
    const recipe = recipes.find((item) => item.id === recipeId);

    if (!recipe || !recipeMatchesPreferences(recipe, preferences)) {
      return;
    }

    const entries = recipe.ingredients.map((ingredient) => ({
      id: createRecipeEntryId(),
      product: ingredient.product,
      quantity: ingredient.quantity,
      mealType,
      eatenAt: new Date().toISOString(),
      origin: "recipe" as const,
    }));

    setMealSaveError(null);
    setMealSaveNotice(null);
    setFridgeSaveError(null);
    setFridgeSaveNotice(null);
    setSavingFridgeAction(`cook-${recipeId}`);

    try {
      await addMealEntriesToCloud(dispatch, meal, entries);

      try {
        await consumeFridgeItemsInCloud(dispatch, fridge, recipe.ingredients);
        setMealSaveNotice(copy.mealAdded);
      } catch {
        setMealSaveNotice(copy.mealAddedFridgeFailed);
        setFridgeSaveError(copy.saveFailed);
      }
    } catch {
      setMealSaveError(copy.mealSaveFailed);
    } finally {
      setSavingFridgeAction(null);
    }
  };

  const runFridgeAction = async (
    actionId: string,
    action: () => Promise<unknown>,
    successMessage?: string,
  ) => {
    setFridgeSaveError(null);
    setFridgeSaveNotice(null);
    setSavingFridgeAction(actionId);

    try {
      await action();
      setFridgeSaveNotice(successMessage ?? null);
    } catch {
      setFridgeSaveError(copy.saveFailed);
    } finally {
      setSavingFridgeAction(null);
    }
  };

  const getQuantityDraft = (itemId: string, fallback: number) =>
    Object.entries(quantityDrafts).find(([key]) => key === itemId)?.[1] ??
    String(fallback);

  const commitQuantityDraft = (itemId: string) => {
    const item = fridge.items.find((entry) => entry.id === itemId);

    if (!item) {
      return;
    }

    const quantity = Number(getQuantityDraft(itemId, item.quantity));

    if (
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      quantity === item.quantity
    ) {
      setQuantityDrafts((current) => {
        const { [itemId]: _removed, ...rest } = current;
        void _removed;
        return rest;
      });
      return;
    }

    void runFridgeAction(
      `quantity-${item.id}`,
      async () => {
        await updateFridgeItemQuantityInCloud(dispatch, fridge, {
          itemId: item.id,
          quantity,
        });
        setQuantityDrafts((current) => {
          const { [itemId]: _removed, ...rest } = current;
          void _removed;
          return rest;
        });
      },
      copy.quantityUpdated,
    );
  };

  return (
    <Paper
      elevation={0}
      sx={{
        p: { xs: 1.4, md: 3 },
        borderRadius: 1,
        border: "1px solid var(--sn-border-soft)",
        backgroundColor: "var(--sn-surface-glass)",
      }}
    >
      <Stack spacing={{ xs: 1.25, md: 2 }}>
        <Stack spacing={0.6}>
          <Typography component="h2" variant="h6" sx={{ fontWeight: 800 }}>
            {copy.title}
          </Typography>
          <Typography
            color="text.secondary"
            sx={{ display: { xs: "none", sm: "block" } }}
          >
            {copy.subtitle}
          </Typography>
        </Stack>

        {mealSaveError ? (
          <Alert severity="error" onClose={() => setMealSaveError(null)}>
            {mealSaveError}
          </Alert>
        ) : null}

        {mealSaveNotice ? (
          <Alert
            severity={fridgeSaveError ? "warning" : "success"}
            onClose={() => setMealSaveNotice(null)}
          >
            {mealSaveNotice}
          </Alert>
        ) : null}

        {fridgeSaveError ? (
          <Alert severity="error" onClose={() => setFridgeSaveError(null)}>
            {fridgeSaveError}
          </Alert>
        ) : null}

        {fridgeSaveNotice ? (
          <Alert severity="success" onClose={() => setFridgeSaveNotice(null)}>
            {fridgeSaveNotice}
          </Alert>
        ) : null}

        <TextField
          fullWidth
          label={copy.search}
          placeholder={copy.searchHint}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />

        {savedProducts.length > 0 && (
          <Stack spacing={1}>
            <Typography sx={{ fontWeight: 700 }}>{copy.quickAdd}</Typography>
            <Stack
              direction="row"
              spacing={1}
              useFlexGap
              flexWrap={{ xs: "nowrap", sm: "wrap" }}
              sx={{
                overflowX: { xs: "auto", sm: "visible" },
                mx: { xs: -1, sm: 0 },
                px: { xs: 1, sm: 0 },
                pb: { xs: 0.5, sm: 0 },
              }}
            >
              {savedProducts.slice(0, 8).map((product) => (
                <Chip
                  key={`saved-${product.id}`}
                  clickable
                  disabled={Boolean(savingFridgeAction)}
                  label={getProductDisplayName(product, appLanguage)}
                  onClick={() => {
                    void runFridgeAction(
                      `saved-${product.id}`,
                      () =>
                        upsertFridgeItemInCloud(dispatch, fridge, {
                          product,
                          quantity: 100,
                        }),
                      copy.addedToFridge,
                    );
                  }}
                />
              ))}
            </Stack>
          </Stack>
        )}

        {displayedResults.length > 0 && (
          <Stack
            direction="row"
            spacing={1}
            useFlexGap
            flexWrap={{ xs: "nowrap", sm: "wrap" }}
            sx={{
              overflowX: { xs: "auto", sm: "visible" },
              mx: { xs: -1, sm: 0 },
              px: { xs: 1, sm: 0 },
              pb: { xs: 0.5, sm: 0 },
            }}
          >
            {displayedResults.map((product) => (
              <Chip
                key={`search-${product.id}`}
                clickable
                disabled={Boolean(savingFridgeAction)}
                color="info"
                variant="outlined"
                label={getProductDisplayName(product, appLanguage)}
                onClick={() => {
                  void runFridgeAction(
                    `search-${product.id}`,
                    async () => {
                      await upsertFridgeItemInCloud(dispatch, fridge, {
                        product,
                        quantity: 100,
                      });
                      setQuery("");
                      setResults([]);
                    },
                    copy.addedToFridge,
                  );
                }}
              />
            ))}
          </Stack>
        )}

        <Stack spacing={1}>
          <Typography sx={{ fontWeight: 700 }}>{copy.selected}</Typography>
          {fridgeItems.length === 0 ? (
            <Alert severity="info">{copy.selectedEmpty}</Alert>
          ) : (
            <Box
              data-fridge-selected-mobile-rail="true"
              sx={MOBILE_FRIDGE_RAIL}
            >
              <Stack direction={{ xs: "row", md: "column" }} spacing={1}>
                {fridgeItems.map((item) => (
                  <Paper
                    key={item.id}
                    variant="outlined"
                    sx={{
                      p: { xs: 1, md: 1.5 },
                      minWidth: { xs: 230, md: 0 },
                      borderRadius: 1,
                      scrollSnapAlign: { xs: "start", md: "none" },
                    }}
                  >
                    <Stack
                      direction={{ xs: "column", md: "row" }}
                      spacing={1.2}
                      alignItems={{ xs: "stretch", md: "center" }}
                    >
                      <Typography
                        sx={{
                          flex: 1,
                          fontWeight: 700,
                          overflowWrap: "anywhere",
                        }}
                      >
                        {getProductDisplayName(item.product, appLanguage)}
                      </Typography>
                      <TextField
                        type="text"
                        size="small"
                        label={`${copy.quantity} (${item.product.unit})`}
                        value={getQuantityDraft(item.id, item.quantity)}
                        onFocus={(event) => selectInputValue(event.target)}
                        onClick={(event) =>
                          selectInputValue(event.currentTarget)
                        }
                        slotProps={{
                          htmlInput: {
                            inputMode: "decimal",
                            enterKeyHint: "done",
                          },
                        }}
                        onChange={(event) => {
                          setQuantityDrafts((current) => ({
                            ...current,
                            [item.id]: event.target.value,
                          }));
                        }}
                        onBlur={() => commitQuantityDraft(item.id)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.currentTarget.blur();
                          }
                        }}
                        sx={{ width: { xs: "100%", md: 180 } }}
                      />
                      <Button
                        size="small"
                        color="error"
                        disabled={savingFridgeAction === `remove-${item.id}`}
                        onClick={() =>
                          void runFridgeAction(
                            `remove-${item.id}`,
                            () =>
                              removeFridgeItemFromCloud(
                                dispatch,
                                fridge,
                                item.id,
                              ),
                            copy.removedFromFridge,
                          )
                        }
                      >
                        {copy.remove}
                      </Button>
                    </Stack>
                  </Paper>
                ))}
              </Stack>
            </Box>
          )}
        </Stack>

        <Stack spacing={1}>
          <Typography sx={{ fontWeight: 700 }}>{copy.suggestions}</Typography>
          {suggestions.length === 0 ? (
            <Alert severity="info">{copy.noSuggestions}</Alert>
          ) : (
            <Box
              data-fridge-suggestions-mobile-rail="true"
              sx={MOBILE_FRIDGE_RAIL}
            >
              <Stack direction={{ xs: "row", md: "column" }} spacing={1}>
                {suggestions.map((item) => (
                  <Paper
                    key={item.id}
                    variant="outlined"
                    sx={{
                      p: { xs: 1.2, md: 2 },
                      minWidth: { xs: 260, md: 0 },
                      borderRadius: 1,
                      scrollSnapAlign: { xs: "start", md: "none" },
                    }}
                  >
                    <Stack spacing={1.2}>
                      <Stack
                        direction="row"
                        spacing={1}
                        useFlexGap
                        flexWrap="wrap"
                      >
                        <Chip
                          label={copy.fromLibrary}
                          color="success"
                          size="small"
                        />
                        <Chip
                          label={`${copy.coverage}: ${Math.round(item.coverage * 100)}%`}
                          size="small"
                          variant="outlined"
                        />
                      </Stack>
                      <Typography sx={{ fontWeight: 800 }}>
                        {item.title}
                      </Typography>
                      <Typography
                        color="text.secondary"
                        sx={{ display: { xs: "none", sm: "block" } }}
                      >
                        {item.description}
                      </Typography>
                      <Typography
                        variant="body2"
                        sx={{ overflowWrap: "anywhere" }}
                      >
                        {copy.missing}:{" "}
                        {item.missingIngredients.length > 0
                          ? item.missingIngredients.join(", ")
                          : "-"}
                      </Typography>
                      {item.recipeId && (
                        <Button
                          variant="contained"
                          size="small"
                          disabled={
                            savingFridgeAction === `cook-${item.recipeId}`
                          }
                          onClick={() => {
                            void handleCookRecipe(item.recipeId);
                          }}
                          sx={{
                            alignSelf: "flex-start",
                            textTransform: "none",
                            fontWeight: 700,
                          }}
                        >
                          {copy.cookNow}
                        </Button>
                      )}
                    </Stack>
                  </Paper>
                ))}
              </Stack>
            </Box>
          )}
        </Stack>
      </Stack>
    </Paper>
  );
};
