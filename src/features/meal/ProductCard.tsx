import { lazy, Suspense, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ChevronDown, Save, Trash2 } from "lucide-react";
import { useDispatch, useSelector } from "react-redux";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Collapse,
  Divider,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { selectSavedProducts } from "./selectors";
import type { AppDispatch, RootState } from "../../app/store";
import type { Product } from "@domain/products/types";
import type { MealType } from "@domain/meal/types";
import { useLanguage } from "../../shared/language";
import {
  getProductDisplayName,
  getProductSourceLabel,
} from "@domain/products/productDisplay";
import { getProductArtwork } from "@domain/products/productArtwork";
import { ProductNutritionFacts } from "./ProductNutritionFacts";
import {
  getProductCategoryKey,
  getProductCategoryLabel,
} from "@domain/products/productCategory";
import {
  formatProductBaseAmount,
  formatProductPortion,
  getDefaultProductQuantity,
  getProductPortionPresets,
} from "@domain/products/productPortions";
import { getNutrientLabel } from "@domain/meal/nutrients";
import { selectInputValue } from "../../shared/lib/inputSelection";
import { playGentleClickSound } from "../../shared/lib/sound";
import {
  addProductIntakeToCloud,
  removeSavedMealProductFromCloud,
  saveMealProductToCloud,
} from "./mealCloudSync";
import { useMealActionFeedback } from "./useMealActionFeedback";
import type { AppLanguage } from "../../shared/types/i18n";
import type { MealIntakeDraft } from "../../../contracts/mealEntryDraft.mjs";
import { useProductIntakeDraft } from "./hooks/useProductIntakeDraft";
import { getMealEntryDraftCopy } from "./mealEntryDraftCopy";

const CatalogContributionCard = lazy(() =>
  import("@features/platform/CatalogContributionCard").then((module) => ({
    default: module.CatalogContributionCard,
  }))
);

interface Props {
  product: Product;
  mealType?: MealType;
  origin?: "manual" | "barcode" | "recipe";
  allowSave?: boolean;
  compact?: boolean;
  intakeDraft?: MealIntakeDraft;
  onDraftResolved?: () => void;
}

const getProductKey = (product: Product) =>
  product.barcode?.trim() ||
  `${product.name.trim().toLowerCase()}-${product.brand?.trim().toLowerCase() ?? ""}`;

const productCardCopy = {
  uk: {
    addedToMeal: "Додано до поточного прийому їжі",
    savedToLibrary: "Збережено у вашій бібліотеці",
    removedFromLibrary: "Прибрано з вашої бібліотеки",
    savingAdd: "Зберігаємо продукт у щоденник...",
    savingLibrary: "Оновлюємо вашу бібліотеку...",
    failedAdd: "Не вдалося додати продукт до щоденника.",
    failedLibrary: "Не вдалося оновити вашу бібліотеку.",
    retry: "Спробувати ще раз",
    statusApproved: "Перевірено базою",
    statusPending: "На модерації",
    statusRejected: "Потрібна перевірка",
    statusPersonal: "Ваш продукт",
    correction: "Уточнити дані",
    correctionHint:
      "Якщо в продукті помилка, надішліть уточнення в спільний каталог. Запис з'явиться після підтвердження.",
    correctionLoading: "Відкриваємо форму уточнення...",
  },
  pl: {
    addedToMeal: "Dodano do bieżącego posiłku",
    savedToLibrary: "Zapisano w Twojej bibliotece",
    removedFromLibrary: "Usunięto z Twojej biblioteki",
    savingAdd: "Zapisujemy produkt w dzienniku...",
    savingLibrary: "Aktualizujemy Twoją bibliotekę...",
    failedAdd: "Nie udało się dodać produktu do dziennika.",
    failedLibrary: "Nie udało się zaktualizować biblioteki.",
    retry: "Spróbuj ponownie",
    statusApproved: "Zweryfikowane w bazie",
    statusPending: "W moderacji",
    statusRejected: "Wymaga sprawdzenia",
    statusPersonal: "Twój produkt",
    correction: "Popraw dane",
    correctionHint:
      "Jeśli produkt ma błąd, wyślij poprawkę do wspólnego katalogu. Wpis pojawi się po zatwierdzeniu.",
    correctionLoading: "Otwieramy formularz poprawki...",
  },
  en: {
    addedToMeal: "Added to the current meal",
    savedToLibrary: "Saved to your library",
    removedFromLibrary: "Removed from your library",
    savingAdd: "Saving product to your diary...",
    savingLibrary: "Updating your library...",
    failedAdd: "Could not add product to your diary.",
    failedLibrary: "Could not update your library.",
    retry: "Try again",
    statusApproved: "Database verified",
    statusPending: "In moderation",
    statusRejected: "Needs review",
    statusPersonal: "Your product",
    correction: "Correct details",
    correctionHint:
      "If this product is wrong, send a correction to the shared catalog. It appears after moderation confirms it.",
    correctionLoading: "Opening correction form...",
  },
} as const;

type ProductCardCopy = (typeof productCardCopy)[AppLanguage];

const SN_SOFT_BORDER = "1px solid var(--sn-border-soft)";

const productRevealVariants = {
  hidden: { opacity: 0, y: -8, scale: 0.985 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { type: "spring", stiffness: 180, damping: 22 },
  },
} as const;

const magicExpandButtonSx = {
  alignSelf: "flex-start",
  px: 0.75,
  borderRadius: 1,
  fontWeight: 900,
  textTransform: "none",
  color: "var(--sn-accent-strong)",
  "&:hover": {
    bgcolor: "rgba(20,184,166,0.08)",
  },
  "& .product-card-expand-icon": {
    display: "inline-flex",
    transition: "transform 180ms ease",
  },
  "@media (prefers-reduced-motion: reduce)": {
    "& .product-card-expand-icon": {
      transition: "none",
    },
  },
} as const;

const getProductCardCopy = (language: AppLanguage): ProductCardCopy => {
  switch (language) {
    case "pl":
      return productCardCopy.pl;
    case "en":
      return productCardCopy.en;
    case "uk":
    default:
      return productCardCopy.uk;
  }
};

const getProductStatusChip = (product: Product, copy: ProductCardCopy) => {
  const status = product.status ?? (product.source === "Manual" ? "personal" : undefined);

  switch (status) {
    case "approved":
      return { label: copy.statusApproved, color: "success" as const };
    case "pending":
      return { label: copy.statusPending, color: "warning" as const };
    case "rejected":
      return { label: copy.statusRejected, color: "error" as const };
    case "personal":
      return { label: copy.statusPersonal, color: "info" as const };
    default:
      return null;
  }
};

export const ProductCard = ({
  product,
  mealType = "snack",
  origin = "manual",
  allowSave = true,
  compact = false,
  intakeDraft,
  onDraftResolved,
}: Props) => {
  const [qty, setQty] = useState(intakeDraft?.quantityInput ?? "");
  const [intakeActive, setIntakeActive] = useState(Boolean(intakeDraft));
  const [quantityError, setQuantityError] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const idempotencySequenceRef = useRef(0);
  const dispatch = useDispatch<AppDispatch>();
  const meal = useSelector((state: RootState) => state.meal);
  const savedProducts = useSelector((state: RootState) => selectSavedProducts(state));
  const { t, appLanguage } = useLanguage();
  const copy = getProductCardCopy(appLanguage);
  const draftCopy = getMealEntryDraftCopy(appLanguage);
  const intake = useProductIntakeDraft({ product, quantityInput: qty, mealType, origin, initialDraft: intakeDraft,
    resetInput: () => { setQty(""); setIntakeActive(false); }, onResolved: onDraftResolved });
  const displayName = getProductDisplayName(product, appLanguage);
  const sourceLabel = getProductSourceLabel(product.source, appLanguage);
  const categoryKey = getProductCategoryKey(product);
  const categoryLabel = getProductCategoryLabel(categoryKey, appLanguage);
  const statusChip = getProductStatusChip(product, copy);
  const portionPresets = getProductPortionPresets(product);
  const defaultQuantity = getDefaultProductQuantity(product);
  const baseAmountLabel = formatProductBaseAmount(product.unit);
  const savedKey = getProductKey(product);
  const isSaved = savedProducts.some((item) => getProductKey(item) === savedKey);
  const {
    notice: mealActionNotice,
    runMealAction,
    retryMealAction,
    clearFeedback,
    isSavingAction,
  } = useMealActionFeedback({
    saving: {
      add: copy.savingAdd,
      edit: copy.savingAdd,
      delete: copy.savingLibrary,
      repeat: copy.savingAdd,
      saveTemplate: copy.savingLibrary,
      applyTemplate: copy.savingAdd,
      saveProduct: copy.savingLibrary,
    },
    confirmed: {
      add: `${copy.addedToMeal}: ${displayName}`,
      edit: `${copy.addedToMeal}: ${displayName}`,
      delete: copy.removedFromLibrary,
      repeat: `${copy.addedToMeal}: ${displayName}`,
      saveTemplate: copy.savedToLibrary,
      applyTemplate: `${copy.addedToMeal}: ${displayName}`,
      saveProduct: copy.savedToLibrary,
    },
    failed: {
      add: copy.failedAdd,
      edit: copy.failedAdd,
      delete: copy.failedLibrary,
      repeat: copy.failedAdd,
      saveTemplate: copy.failedLibrary,
      applyTemplate: copy.failedAdd,
      saveProduct: copy.failedLibrary,
    },
    retry: copy.retry,
  });
  const addActionId = `product-add-${savedKey}-${mealType}`;
  const saveActionId = `product-save-${savedKey}`;
  const saving = intake.pending || isSavingAction(addActionId) || isSavingAction(saveActionId);

  const createAddIdempotencyKey = () => {
    idempotencySequenceRef.current += 1;

    const nonce =
      globalThis.crypto?.randomUUID?.() ?? `attempt-${idempotencySequenceRef.current}`;

    return `${origin}-${mealType}-${savedKey}-${nonce}`;
  };

  const handleAddQuantity = async (quantity: number, clearInput = true) => {
    if (Number.isNaN(quantity) || quantity <= 0) {
      setQuantityError(t("meal.invalidQuantity"));
      return;
    }

    const idempotencyKey = createAddIdempotencyKey();
    const action = intake.prepareIntake(clearInput, async (completion) => {
        const result = await addProductIntakeToCloud(dispatch, {
          source: origin === "barcode" ? "barcode" : "search",
          product,
          barcode: product.barcode,
          quantity,
          mealType,
          idempotencyKey,
          ...completion,
          options: {
            saveToLibrary: false,
            submitToCatalog: false,
          },
        });

        if (!result.outcomes?.mealAdded) {
          throw new Error("Backend did not confirm the meal entry.");
        }
    });
    const saved = await runMealAction({ actionId: addActionId, kind: "add", action });

    if (saved) {
      setQuantityError(null);

    }
  };

  const handleAdd = () => {
    const quantity = qty.trim() ? Number(qty) : defaultQuantity;

    void handleAddQuantity(quantity, Boolean(qty.trim()));
  };

  const handleToggleSave = async () => {
    await runMealAction({
      actionId: saveActionId,
      kind: isSaved ? "delete" : "saveProduct",
      action: () =>
        isSaved
          ? removeSavedMealProductFromCloud(dispatch, meal, savedKey)
          : saveMealProductToCloud(dispatch, meal, product),
    });
  };

  const toggleCorrection = () => {
    playGentleClickSound();
    setCorrectionOpen((current) => !current);
  };

  const toggleDetails = () => {
    playGentleClickSound();
    setDetailsOpen((current) => !current);
  };

  const nutrients = product.nutrients;
  const parsedQuantity = Number(qty);
  const trackedQuantity =
    !Number.isNaN(parsedQuantity) && parsedQuantity > 0 ? parsedQuantity : defaultQuantity;
  const baseQuantity = product.unit === "piece" ? 1 : 100;
  const quantityFactor = trackedQuantity / baseQuantity;
  const estimatedCalories = nutrients.calories * quantityFactor;
  const estimatedProtein = nutrients.protein * quantityFactor;
  const estimatedFat = nutrients.fat * quantityFactor;
  const estimatedCarbs = nutrients.carbs * quantityFactor;

  return (
    <Card
      sx={{
        minWidth: 0,
        height: "auto",
        alignSelf: "start",
        overflow: "hidden",
        borderRadius: 1,
        border: SN_SOFT_BORDER,
        boxShadow: "none",
        "& .MuiButton-root": {
          minWidth: 0,
        },
      }}
    >
      <Box
        component="img"
        src={getProductArtwork(product)}
        alt={displayName}
        sx={{
          display: "block",
          width: "100%",
          height: compact ? { xs: 84, sm: 98, md: 108 } : { xs: 132, sm: 142, md: 148 },
          objectFit: "cover",
          backgroundColor: "rgba(15, 23, 42, 0.06)",
        }}
      />
      <CardContent sx={{ p: { xs: compact ? 1.1 : 1.35, md: compact ? 1.25 : 1.6 } }}>
        <Stack spacing={compact ? 0.8 : 1.05}>
          {mealActionNotice ? (
            <Alert
              severity={mealActionNotice.severity}
              onClose={clearFeedback}
              action={
                mealActionNotice.retryable ? (
                  <Button color="inherit" size="small" onClick={() => void retryMealAction()}>
                    {copy.retry}
                  </Button>
                ) : undefined
              }
            >
              {mealActionNotice.text}
            </Alert>
          ) : null}

          <Stack direction="row" spacing={0.5} alignItems="flex-start" justifyContent="space-between">
            <Typography
              component="h3"
              variant="subtitle1"
              sx={{
                fontWeight: 900,
                lineHeight: 1.2,
                overflowWrap: "anywhere",
                fontSize: compact ? { xs: 15, md: 16 } : undefined,
              }}
            >
              {displayName}
            </Typography>
            {isSaved && <Typography sx={{ fontSize: "1.2rem" }}>⭐</Typography>}
          </Stack>

          <Stack direction="row" spacing={0.6} useFlexGap flexWrap="wrap">
            <Chip
              label={categoryLabel}
              size="small"
              sx={{ fontWeight: 700 }}
            />
            {statusChip ? (
              <Chip
                label={statusChip.label}
                size="small"
                color={statusChip.color}
                variant="outlined"
                sx={{ fontWeight: 700 }}
              />
            ) : null}
          </Stack>

          {(product.brand || product.source) && (
            <Typography variant="body2" color="text.secondary">
              {[product.brand, sourceLabel].filter(Boolean).join(" / ")}
            </Typography>
          )}

          <Typography variant={compact ? "body2" : "body1"}>
            {nutrients.calories.toFixed(0)} {t("common.kcal")} / {baseAmountLabel}
          </Typography>

          <Stack direction="row" spacing={0.6} useFlexGap flexWrap="wrap">
            <Chip
              label={`${getNutrientLabel("protein", appLanguage)} ${nutrients.protein.toFixed(
                1
              )} ${t("common.g")}`}
              size="small"
            />
            <Chip
              label={`${getNutrientLabel("fat", appLanguage)} ${nutrients.fat.toFixed(1)} ${t(
                "common.g"
              )}`}
              size="small"
            />
            <Chip
              label={`${getNutrientLabel("carbs", appLanguage)} ${nutrients.carbs.toFixed(
                1
              )} ${t("common.g")}`}
              size="small"
            />
            {nutrients.sugars > 0 ? (
              <Chip
                label={`${getNutrientLabel("sugars", appLanguage)} ${nutrients.sugars.toFixed(
                  1
                )} ${t("common.g")}`}
                size="small"
                variant="outlined"
              />
            ) : null}
          </Stack>

          <TextField
            fullWidth
            size="small"
            type="text"
            label={`${t("meal.quantity")} (${product.unit})`}
            placeholder={String(defaultQuantity)}
            value={qty}
            error={Boolean(quantityError)}
            helperText={quantityError}
            disabled={saving}
            onFocus={(event) => { setIntakeActive(true); selectInputValue(event.target); }}
            onClick={(event) => selectInputValue(event.currentTarget)}
            onChange={(event) => {
              setQty(event.target.value);
              setQuantityError(null);
            }}
            slotProps={{
              htmlInput: {
                inputMode: "decimal",
                enterKeyHint: "done",
              },
            }}
          />

          <Stack spacing={0.8}>
            {!compact ? (
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {t("productCard.quickPortions")}
              </Typography>
            ) : null}
            <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap">
              {portionPresets.map((preset) => (
                <Button
                  key={preset}
                  size="small"
                  variant={parsedQuantity === preset ? "contained" : "outlined"}
                  onClick={() => {
                    setQty(String(preset));
                    setQuantityError(null);
                  }}
                  sx={{ minWidth: 54, px: 1 }}
                >
                  {formatProductPortion(preset, product.unit)}
                </Button>
              ))}
            </Stack>
          </Stack>

          <Box
            sx={{
              p: 1.2,
              borderRadius: 1,
              backgroundColor: "var(--sn-surface-elevated)",
              border: SN_SOFT_BORDER,
            }}
          >
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              {trackedQuantity} {product.unit}: {estimatedCalories.toFixed(0)} {t("common.kcal")}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t("dashboard.protein")}: {estimatedProtein.toFixed(1)} {t("common.g")} /{" "}
              {t("dashboard.fat")}: {estimatedFat.toFixed(1)} {t("common.g")} /{" "}
              {t("dashboard.carbs")}: {estimatedCarbs.toFixed(1)} {t("common.g")}
            </Typography>
          </Box>

          {intake.available && (intakeActive || qty !== "" || detailsOpen || intake.hasSavedDraft || intakeDraft) ? (
            <Stack spacing={0.75} sx={{ minWidth: 0 }}>
              {intakeDraft && !intake.savedHere ? <Typography variant="body2" color="text.secondary">{draftCopy.intakeRestored}</Typography> : null}
              {intake.savedHere ? <Alert severity="success">{draftCopy.saved}</Alert> : null}
              {intake.error ? <Alert severity="error">{intake.error === "changed" ? draftCopy.intakeChanged : draftCopy.intakeFailed}</Alert> : null}
              {intake.limitReached ? <Typography variant="body2" color="text.secondary">{draftCopy.limit}</Typography> : null}
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                <Button startIcon={<Save size={18} />} sx={{ minHeight: 44 }} disabled={saving || intake.limitReached || intake.confirmed} onClick={() => void intake.save()}>{draftCopy.save}</Button>
                {intake.hasSavedDraft ? <Button color="error" startIcon={<Trash2 size={18} />} sx={{ minHeight: 44 }} disabled={saving} onClick={() => void intake.discard()}>{draftCopy.discard}</Button> : null}
              </Stack>
            </Stack>
          ) : null}

          {!compact ? (
            <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap">
              {portionPresets.slice(0, 3).map((preset) => (
                <Button
                  key={`quick-add-${preset}`}
                  size="small"
                  variant="outlined"
                  onClick={() => void handleAddQuantity(preset, false)}
                  disabled={saving}
                  sx={{ minWidth: 72, px: 1 }}
                >
                  +{formatProductPortion(preset, product.unit)}
                </Button>
              ))}
            </Stack>
          ) : null}

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns:
                "repeat(auto-fit, minmax(min(100%, 138px), 1fr))",
              gap: 0.8,
            }}
          >
            <Button
              variant="contained"
              fullWidth
              onClick={handleAdd}
              disabled={saving}
              sx={{
                alignSelf: "stretch",
                minHeight: 40,
                px: 1,
                whiteSpace: "normal",
                lineHeight: 1.2,
              }}
            >
              {t("meal.add")}
            </Button>
            {allowSave && (
              <Button
                variant="outlined"
                fullWidth
                onClick={() => void handleToggleSave()}
                disabled={saving}
                sx={{
                  alignSelf: "stretch",
                  minHeight: 40,
                  px: 1,
                  whiteSpace: "normal",
                  lineHeight: 1.2,
                }}
              >
                {isSaved ? "⭐ " + t("productCard.remove") : "☆ " + t("productCard.save")}
              </Button>
            )}
          </Box>

          <Button
            variant="text"
            onClick={toggleCorrection}
            aria-expanded={correctionOpen}
            data-product-correction-action="catalog-contribution"
            data-product-magic-expand="catalog-correction"
            endIcon={
              <Box
                component="span"
                className="product-card-expand-icon"
                sx={{ transform: correctionOpen ? "rotate(180deg)" : "rotate(0deg)" }}
              >
                <ChevronDown size={16} aria-hidden="true" />
              </Box>
            }
            sx={magicExpandButtonSx}
          >
            {copy.correction}
          </Button>

          <Collapse in={correctionOpen} timeout="auto" unmountOnExit>
            <Box
              component={motion.div}
              data-product-magic-expand-panel="catalog-correction"
              variants={productRevealVariants}
              initial="hidden"
              animate="visible"
              sx={{
                mt: 0.2,
                "@media (prefers-reduced-motion: reduce)": {
                  transform: "none !important",
                },
              }}
            >
              <Alert severity="info" sx={{ mb: 1.2 }}>
                {copy.correctionHint}
              </Alert>
              <Suspense
                fallback={
                  <Typography color="text.secondary" variant="body2">
                    {copy.correctionLoading}
                  </Typography>
                }
              >
                <CatalogContributionCard
                  key={`product-correction-${savedKey}`}
                  compact
                  initialProduct={product}
                />
              </Suspense>
            </Box>
          </Collapse>

          <Button
            variant="text"
            onClick={toggleDetails}
            aria-expanded={detailsOpen}
            data-product-magic-expand="nutrition-facts"
            endIcon={
              <Box
                component="span"
                className="product-card-expand-icon"
                sx={{ transform: detailsOpen ? "rotate(180deg)" : "rotate(0deg)" }}
              >
                <ChevronDown size={16} aria-hidden="true" />
              </Box>
            }
            sx={magicExpandButtonSx}
          >
            {detailsOpen ? t("productCard.hide") : t("productCard.details")}
          </Button>

          <Collapse in={detailsOpen} timeout="auto" unmountOnExit>
            <Box
              component={motion.div}
              data-product-magic-expand-panel="nutrition-facts"
              variants={productRevealVariants}
              initial="hidden"
              animate="visible"
              sx={{
                mt: 0.2,
                p: { xs: 0.85, sm: 1 },
                borderRadius: 1,
                border: SN_SOFT_BORDER,
                background:
                  "linear-gradient(135deg, rgba(255,255,255,0.78), var(--sn-surface-glass))",
                boxShadow: "0 18px 44px rgba(15,23,42,0.08)",
                "@media (prefers-reduced-motion: reduce)": {
                  transform: "none !important",
                },
              }}
            >
              <Divider sx={{ mb: 1.5 }} />
              <ProductNutritionFacts product={product} />
            </Box>
          </Collapse>
        </Stack>
      </CardContent>
    </Card>
  );
};
