import {
  Alert,
  Button,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import type { MealEntry, MealType } from "@domain/meal/types";
import type { Product } from "@domain/products/types";
import { getProductDisplayName } from "@domain/products/productDisplay";
import { useLanguage } from "../../shared/language";
import {
  formatProductPortion,
} from "@domain/products/productPortions";
import { selectInputValue } from "../../shared/lib/inputSelection";
import { useMealEntryEditor } from "./hooks/useMealEntryEditor";
import { createProductKey } from "./productIdentity";
import type { AppLanguage } from "@shared/types/i18n";
import { FilePenLine, Save, Trash2 } from "lucide-react";
import { getMealEntryDraftCopy } from "./mealEntryDraftCopy";

interface Props {
  entry: MealEntry;
  draftOnly?: boolean;
}

const editorCopy = {
  uk: {
    edit: "Редагувати",
    editTitle: "Редагування запису",
    mealType: "Тип прийому їжі",
    replaceProduct: "Замінити продукт",
    replacePlaceholder: "Пошук за назвою, брендом або аліасом",
    selected: "Обрано",
    select: "Використати",
    cancel: "Скасувати",
    save: "Зберегти",
    saveFailed: "Не вдалося зберегти зміни. Спробуйте ще раз.",
    entryChanged: "Запис уже змінився. Ваші правки залишилися тут; закрийте редактор і відкрийте актуальний запис.",
    quickPortions: "Швидкі порції",
    noMatches: "Не знайдено відповідних продуктів у каталозі або онлайн-базах.",
  },
  pl: {
    edit: "Edytuj",
    editTitle: "Edycja wpisu",
    mealType: "Typ posiłku",
    replaceProduct: "Zamień produkt",
    replacePlaceholder: "Szukaj po nazwie, marce lub aliasie",
    selected: "Wybrano",
    select: "Użyj",
    cancel: "Anuluj",
    save: "Zapisz",
    saveFailed: "Nie udało się zapisać zmian. Spróbuj ponownie.",
    entryChanged: "Wpis już się zmienił. Twoje poprawki są nadal tutaj; zamknij edytor i otwórz aktualny wpis.",
    quickPortions: "Szybkie porcje",
    noMatches: "Nie znaleziono pasujących produktów w katalogu ani bazach online.",
  },
  en: {
    edit: "Edit",
    editTitle: "Edit entry",
    mealType: "Meal type",
    replaceProduct: "Replace product",
    replacePlaceholder: "Search by name, brand, or alias",
    selected: "Selected",
    select: "Use",
    cancel: "Cancel",
    save: "Save",
    saveFailed: "Could not save changes. Please try again.",
    entryChanged: "This entry has changed. Your edits are still here; close the editor and open the current entry.",
    quickPortions: "Quick portions",
    noMatches: "No matching products found in catalog or online databases.",
  },
} as const;

type EditorCopy = (typeof editorCopy)[AppLanguage];

const getEditorCopy = (language: AppLanguage): EditorCopy => {
  switch (language) {
    case "pl":
      return editorCopy.pl;
    case "en":
      return editorCopy.en;
    case "uk":
    default:
      return editorCopy.uk;
  }
};

const CandidateProductCard = ({
  active,
  appLanguage,
  product,
  selectLabel,
  selectedLabel,
  unitLabel,
  onSelect,
  disabled,
}: {
  active: boolean;
  appLanguage: AppLanguage;
  product: Product;
  selectLabel: string;
  selectedLabel: string;
  unitLabel: string;
  onSelect: () => void;
  disabled: boolean;
}) => (
  <Paper
    variant="outlined"
    sx={{
      p: 1.25,
      borderRadius: 3,
      borderColor: active ? "primary.main" : "rgba(15, 23, 42, 0.12)",
    }}
  >
    <Stack
      direction={{ xs: "column", sm: "row" }}
      spacing={1}
      justifyContent="space-between"
      alignItems={{ xs: "flex-start", sm: "center" }}
    >
      <Stack spacing={0.3}>
        <Typography sx={{ fontWeight: 700 }}>
          {getProductDisplayName(product, appLanguage)}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {product.nutrients.calories.toFixed(0)} {unitLabel} / 100 {product.unit}
        </Typography>
      </Stack>
      <Button variant={active ? "contained" : "outlined"} onClick={onSelect} disabled={disabled}>
        {active ? selectedLabel : selectLabel}
      </Button>
    </Stack>
  </Paper>
);

export const MealEntryEditorPanel = ({ entry, draftOnly = false }: Props) => {
  const { appLanguage, t } = useLanguage();
  const copy = getEditorCopy(appLanguage);
  const draftCopy = getMealEntryDraftCopy(appLanguage);
  const editor = useMealEntryEditor(entry, { ...copy, draftChanged: draftCopy.changed });

  const mealLabels: Record<MealType, string> = {
    breakfast: t("mealType.breakfast"),
    lunch: t("mealType.lunch"),
    dinner: t("mealType.dinner"),
    snack: t("mealType.snack"),
  };

  return (
    <>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
        <Button onClick={editor.openEditor} disabled={editor.saving} sx={{ minHeight: 44 }} startIcon={editor.savedDraft ? <FilePenLine size={18} /> : undefined}>{editor.savedDraft ? draftCopy.resume : copy.edit}</Button>
        {draftOnly ? <Button color="error" onClick={editor.discardDraft} disabled={editor.saving} sx={{ minHeight: 44 }} startIcon={<Trash2 size={18} />}>{draftCopy.discard}</Button> : <Button color="error" onClick={editor.removeEntry} disabled={editor.saving}>
          {t("mealBuilder.remove")}
        </Button>}
      </Stack>

      {!editor.open && editor.saveError ? <Alert severity="error">{editor.saveError}</Alert> : null}

      {editor.open && (
        <Paper
          className="sn-premium-panel"
          variant="outlined"
          sx={{
            mt: 1,
            p: { xs: 1.5, sm: 2 },
            borderRadius: 1,
            borderColor: "rgba(15, 118, 110, 0.28)",
          }}
        >
          <Stack spacing={2}>
            {editor.draftLimitReached ? <Alert severity="warning">{draftCopy.limit}</Alert> : null}
            {editor.savedDraft ? <Alert severity={editor.draftConfirmed ? "success" : "info"} role="status">{editor.draftConfirmed ? draftCopy.saved : draftCopy.restored}</Alert> : null}
            {editor.saveError ? (
              <Alert severity="error">{editor.saveError}</Alert>
            ) : null}

            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={1}
              justifyContent="space-between"
              alignItems={{ xs: "flex-start", sm: "center" }}
            >
              <Typography sx={{ fontWeight: 900 }}>{copy.editTitle}</Typography>
              <Button onClick={editor.closeEditor} size="small">
                {copy.cancel}
              </Button>
            </Stack>

            <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 3 }}>
              <Stack spacing={0.5}>
                <Typography sx={{ fontWeight: 700 }}>
                  {getProductDisplayName(entry.product, appLanguage)}
                </Typography>
                <Typography color="text.secondary" variant="body2">
                  {entry.quantity} {entry.product.unit} - {editor.entryCalories.toFixed(0)}{" "}
                  {t("common.kcal")}
                </Typography>
              </Stack>
            </Paper>

            <TextField
              type="text"
              label={`${t("meal.quantity")} (${editor.selectedProduct.unit})`}
              value={editor.quantity}
              disabled={editor.saving}
              onChange={(event) => editor.updateQuantityInput(event.target.value)}
              onFocus={(event) => selectInputValue(event.target)}
              onClick={(event) => selectInputValue(event.currentTarget)}
              slotProps={{
                htmlInput: {
                  inputMode: "decimal",
                  enterKeyHint: "done",
                },
              }}
            />

            <Stack spacing={1}>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                {copy.quickPortions}
              </Typography>
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                {editor.portionPresets.map((preset) => (
                  <Button
                    key={preset}
                    size="small"
                    disabled={editor.saving}
                    variant={editor.quantity === preset ? "contained" : "outlined"}
                    onClick={() => editor.setQuantity(preset)}
                  >
                    {formatProductPortion(preset, editor.selectedProduct.unit)}
                  </Button>
                ))}
              </Stack>
            </Stack>

            <TextField
              select
              label={copy.mealType}
              value={editor.mealType}
              disabled={editor.saving}
              onChange={(event) => editor.setMealType(event.target.value as MealType)}
            >
              {Object.entries(mealLabels).map(([value, label]) => (
                <MenuItem key={value} value={value}>
                  {label}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              label={copy.replaceProduct}
              value={editor.searchQuery}
              disabled={editor.saving}
              onChange={(event) => editor.setSearchQuery(event.target.value)}
              placeholder={copy.replacePlaceholder}
            />

            <Stack spacing={1}>
              <Typography sx={{ fontWeight: 700 }}>
                {copy.selected}: {getProductDisplayName(editor.selectedProduct, appLanguage)}
              </Typography>
              {editor.candidateProducts.length === 0 ? (
                <Typography color="text.secondary">{copy.noMatches}</Typography>
              ) : (
                editor.candidateProducts.map((product) => {
                  const active =
                    createProductKey(product) === createProductKey(editor.selectedProduct);

                  return (
                    <CandidateProductCard
                      key={createProductKey(product)}
                      active={active}
                      disabled={editor.saving}
                      appLanguage={appLanguage}
                      product={product}
                      selectLabel={copy.select}
                      selectedLabel={copy.selected}
                      unitLabel={t("common.kcal")}
                      onSelect={() => editor.setSelectedProduct(product)}
                    />
                  );
                })
              )}
            </Stack>
            <Stack direction="row" spacing={1} justifyContent="flex-end" useFlexGap flexWrap="wrap">
              {editor.savedDraft ? <Button color="error" onClick={editor.discardDraft} disabled={editor.saving} sx={{ minHeight: 44 }} startIcon={<Trash2 size={18} />}>{draftCopy.discard}</Button> : null}
              <Button onClick={editor.saveDraft} disabled={editor.saving || editor.draftLimitReached} sx={{ minHeight: 44 }} startIcon={<Save size={18} />}>{draftCopy.save}</Button>
              <Button onClick={editor.closeEditor}>{copy.cancel}</Button>
              <Button
                variant="contained"
                onClick={editor.saveEditor}
                disabled={editor.saving || typeof editor.quantity !== "number" || editor.quantity <= 0}
              >
                {copy.save}
              </Button>
            </Stack>
          </Stack>
        </Paper>
      )}
    </>
  );
};
