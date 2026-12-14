import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { nanoid } from "@reduxjs/toolkit";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Chip,
  Collapse,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import type { CatalogProductItem, CatalogProductSubmissionPayload } from "../../shared/types/platform";
import type { RootState } from "@app/store";
import type { Product } from "@domain/products/types";
import {
  findCatalogDuplicateCandidates,
  listOwnCatalogSubmissions,
  submitCatalogSubmission,
} from "../../shared/api/platform";
import { selectInputValue } from "../../shared/lib/inputSelection";
import { useLanguage } from "../../shared/language";
import type { AppLanguage } from "../../shared/types/i18n";
import { getKnownProductCategoryOptions } from "@domain/products/productCategory";
import { captureRemoteStateOwner } from "@shared/lib/remoteStateCache";
import {
  buildCatalogContributionPayload,
  canSubmitCatalogContribution,
  createCatalogContributionFormFromProduct,
  createInitialCatalogContributionForm,
  createInitialCatalogContributionSubmissionState,
  resolveCatalogContributionNotice,
  type CatalogContributionForm,
  type CatalogContributionSubmissionState,
} from "./catalogContributionModel";

const catalogCopy = {
  uk: {
    title: "Користувацька база продуктів",
    subtitle:
      "Додайте відсутній продукт у каталог. Якщо модератор підтвердить запис, він стане доступним усім.",
    name: "Назва",
    category: "Категорія",
    categoryCustom: "Власна категорія",
    brand: "Бренд",
    barcode: "Штрихкод",
    imageUrl: "Фото / URL упаковки",
    calories: "Калорії",
    protein: "Білки",
    fat: "Жири",
    carbs: "Вуглеводи",
    submit: "Надіслати на модерацію",
    ownSubmissions: "Мої відправки",
    showSubmissions: "Показати мої відправки",
    hideSubmissions: "Сховати відправки",
    optionalDetails: "Бренд, штрихкод і фото",
    hideOptionalDetails: "Сховати додаткове",
    duplicates: "Можливі дублікати",
    duplicateAssistant:
      "це блюдо вже є. Краще використати готове або перевірити дубль перед створенням нового.",
    submitting: "Відправляю продукт у спільну базу...",
    accepted: "Спільна база прийняла продукт на модерацію.",
    failed: "Не вдалося підтвердити відправку продукту.",
    retry: "Спробувати ще раз",
    loading: "Завантажую відправки...",
    duplicatesUnavailable: "Не вдалося перевірити можливі дублікати.",
    backendUnavailable:
      "Не вдалося завантажити ваші відправки.",
    status: {
      pending: "Очікує",
      approved: "Підтверджено",
      rejected: "Відхилено",
    },
  },
  pl: {
    title: "Baza produktów użytkowników",
    subtitle:
      "Dodaj brakujący produkt do katalogu. Gdy moderator go zatwierdzi, będzie dostępny dla wszystkich.",
    name: "Nazwa",
    category: "Kategoria",
    categoryCustom: "Własna kategoria",
    brand: "Marka",
    barcode: "Kod kreskowy",
    imageUrl: "Zdjęcie / URL opakowania",
    calories: "Kalorie",
    protein: "Białko",
    fat: "Tłuszcz",
    carbs: "Węglowodany",
    submit: "Wyślij do moderacji",
    ownSubmissions: "Moje zgłoszenia",
    showSubmissions: "Pokaż moje zgłoszenia",
    hideSubmissions: "Ukryj zgłoszenia",
    optionalDetails: "Marka, kod kreskowy i zdjęcie",
    hideOptionalDetails: "Ukryj dodatkowe",
    duplicates: "Możliwe duplikaty",
    duplicateAssistant:
      "to danie już istnieje. Lepiej użyć gotowego wpisu albo sprawdzić duplikat przed utworzeniem nowego.",
    submitting: "Wysyłam produkt do wspólnej bazy...",
    accepted: "Wspólna baza przyjęła produkt do moderacji.",
    failed: "Nie udało się potwierdzić wysłania produktu.",
    retry: "Spróbuj ponownie",
    loading: "Wczytuję zgłoszenia...",
    duplicatesUnavailable: "Nie udało się sprawdzić możliwych duplikatów.",
    backendUnavailable:
      "Nie udało się wczytać Twoich zgłoszeń.",
    status: {
      pending: "Oczekuje",
      approved: "Zatwierdzono",
      rejected: "Odrzucono",
    },
  },
  en: {
    title: "User product database",
    subtitle:
      "Add a missing product to the catalog. If a moderator approves it, it becomes available to everyone.",
    name: "Name",
    category: "Category",
    categoryCustom: "Custom category",
    brand: "Brand",
    barcode: "Barcode",
    imageUrl: "Photo / package URL",
    calories: "Calories",
    protein: "Protein",
    fat: "Fat",
    carbs: "Carbs",
    submit: "Send for moderation",
    ownSubmissions: "My submissions",
    showSubmissions: "Show my submissions",
    hideSubmissions: "Hide submissions",
    optionalDetails: "Brand, barcode, and photo",
    hideOptionalDetails: "Hide optional",
    duplicates: "Possible duplicates",
    duplicateAssistant:
      "this dish already exists. It is better to use the existing item or check the duplicate before creating a new one.",
    submitting: "Sending product to the shared catalog...",
    accepted: "Shared catalog accepted the product for moderation.",
    failed: "The product submission could not be confirmed.",
    retry: "Try again",
    loading: "Loading submissions...",
    duplicatesUnavailable: "Possible duplicates could not be checked.",
    backendUnavailable:
      "Your submissions could not be loaded.",
    status: {
      pending: "Pending",
      approved: "Approved",
      rejected: "Rejected",
    },
  },
} as const;

type CatalogCopy = (typeof catalogCopy)[AppLanguage];
const SUBMISSIONS_QUERY_KEY = "catalog-submissions";

const getCatalogCopy = (language: AppLanguage): CatalogCopy => {
  switch (language) {
    case "pl":
      return catalogCopy.pl;
    case "en":
      return catalogCopy.en;
    case "uk":
    default:
      return catalogCopy.uk;
  }
};

const getSubmissionStatusLabel = (
  copy: CatalogCopy,
  status: CatalogProductItem["status"]
) => {
  switch (status) {
    case "approved":
      return copy.status.approved;
    case "rejected":
      return copy.status.rejected;
    case "pending":
    default:
      return copy.status.pending;
  }
};

const getSubmissionCategoryLabel = ({
  item,
  categoryOptions,
  copy,
}: {
  item: CatalogProductItem;
  categoryOptions: { key: string; label: string }[];
  copy: CatalogCopy;
}) => {
  const category = String(item.category ?? "").trim();
  const brand = String(item.brand ?? "").trim();

  if (category) {
    return (
      categoryOptions.find((option) => option.key === category)?.label || category
    );
  }

  return brand || copy.categoryCustom;
};

interface CatalogContributionCardProps {
  initialName?: string;
  initialProduct?: Product;
  compact?: boolean;
}

export const CatalogContributionCard = ({
  initialName = "",
  initialProduct,
  compact = false,
}: CatalogContributionCardProps) => {
  const { appLanguage } = useLanguage();
  const copy = getCatalogCopy(appLanguage);
  const [owner] = useState(captureRemoteStateOwner);
  const userId = useSelector((state: RootState) => state.auth.user?.id);
  const client = useQueryClient();
  const mounted = useRef(false), busy = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const isCurrentView = useCallback(() => mounted.current && Boolean(owner.ownerUserId) && owner.isCurrent() && userId === owner.ownerUserId, [owner, userId]);
  const hasOwner = Boolean(owner.ownerUserId) && owner.isCurrent() && userId === owner.ownerUserId;
  const categoryOptions = useMemo(
    () => getKnownProductCategoryOptions(appLanguage),
    [appLanguage]
  );
  const [form, setForm] = useState(() =>
    initialProduct
      ? createCatalogContributionFormFromProduct(initialProduct, initialName)
      : createInitialCatalogContributionForm(initialName)
  );
  const [showOptionalDetails, setShowOptionalDetails] = useState(!compact);
  const [showSubmissions, setShowSubmissions] = useState(!compact);
  const attemptRef = useRef<{ payload: CatalogProductSubmissionPayload; form: CatalogContributionForm } | null>(null);
  const [submissionState, setSubmissionState] =
    useState<CatalogContributionSubmissionState>(
      createInitialCatalogContributionSubmissionState
    );
  const submissionNotice = useMemo(
    () => resolveCatalogContributionNotice(submissionState, copy),
    [copy, submissionState]
  );

  const submissionsKey = [SUBMISSIONS_QUERY_KEY, owner.ownerUserId, owner.epoch];
  const ownQuery = useQuery({ queryKey: submissionsKey, queryFn: ({ signal }) => listOwnCatalogSubmissions(owner, signal),
    enabled: hasOwner, retry: false, staleTime: 0 });
  const submissions = ownQuery.isError ? [] : ownQuery.data ?? [];
  const lookupName = form.name.trim(), lookupBarcode = form.barcode.replace(/\D/g, "");
  const [lookup, setLookup] = useState({ name: "", barcode: "" });
  useEffect(() => {
    if (!hasOwner || lookupName.length < 3) return;
    const timer = window.setTimeout(() => setLookup({ name: lookupName, barcode: lookupBarcode }), 280);
    return () => window.clearTimeout(timer);
  }, [hasOwner, lookupBarcode, lookupName]);
  const lookupReady = hasOwner && lookupName.length >= 3 && lookup.name === lookupName && lookup.barcode === lookupBarcode;
  const duplicatesQuery = useQuery({ queryKey: ["catalog-duplicates", owner.ownerUserId, owner.epoch, lookup.name, lookup.barcode],
    queryFn: ({ signal }) => findCatalogDuplicateCandidates(lookup, owner, signal), enabled: lookupReady, retry: false, staleTime: 0 });
  const duplicates = lookupReady && !duplicatesQuery.isError ? duplicatesQuery.data ?? [] : [];

  const canSubmit = useMemo(() => canSubmitCatalogContribution(form), [form]);

  const submitCatalogPayload = useCallback(
    async (payload: NonNullable<ReturnType<typeof buildCatalogContributionPayload>>) => {
      if (!isCurrentView() || busy.current) return;
      const previous = attemptRef.current;
      const attempt = previous && (previous.payload === payload || previous.form === form)
        ? previous : { payload: { ...payload, requestId: nanoid() }, form };
      attemptRef.current = attempt; busy.current = true;
      setSubmissionState({ status: "submitting", payload: attempt.payload });

      try {
        const response = await submitCatalogSubmission(attempt.payload, owner);
        if (!isCurrentView()) return;
        client.setQueryData<CatalogProductItem[]>([SUBMISSIONS_QUERY_KEY, owner.ownerUserId, owner.epoch], (previous) =>
          [response.item, ...(previous ?? []).filter((item) => item.id !== response.item.id)]);
        setForm((current) => current === attempt.form ? createInitialCatalogContributionForm() : current);
        setSubmissionState({ status: "accepted" });
        // A follow-up read failure must not make a confirmed creation retryable.
        void client.invalidateQueries({ queryKey: [SUBMISSIONS_QUERY_KEY, owner.ownerUserId, owner.epoch] }).catch(() => undefined);
      } catch {
        if (!isCurrentView()) return;
        setSubmissionState({
          status: "failed",
          payload: attempt.payload,
          message: copy.retry,
        });
      } finally {
        busy.current = false;
      }
    },
    [client, copy.retry, form, isCurrentView, owner]
  );

  const handleSubmit = async () => {
    const payload = buildCatalogContributionPayload(form);

    if (!payload) {
      return;
    }

    await submitCatalogPayload(payload);
  };

  if (!hasOwner) return null;

  return (
    <Paper
      elevation={0}
      sx={{
        p: { xs: compact ? 1.5 : 2.5, md: compact ? 2 : 3 },
        borderRadius: 1,
        border: "1px solid var(--sn-border-soft)",
        minWidth: 0,
        backgroundColor: "var(--sn-surface-glass)",
      }}
    >
      <Stack spacing={compact ? 1.5 : 2}>
        <Stack spacing={0.6}>
          <Typography
            component="h2"
            variant="h6"
            sx={{ fontWeight: 800, fontSize: { xs: compact ? 17 : 20, md: 20 } }}
          >
            {copy.title}
          </Typography>
          <Typography color="text.secondary" variant={compact ? "body2" : "body1"}>
            {copy.subtitle}
          </Typography>
        </Stack>

        {ownQuery.isError && (
          <Alert severity="warning" action={<Button onClick={() => void ownQuery.refetch()} sx={{ minHeight: 44 }}>{copy.retry}</Button>}>
            {copy.backendUnavailable}
          </Alert>
        )}
        {submissionNotice ? (
          <Alert
            severity={submissionNotice.severity}
            action={
              submissionNotice.retryable && submissionState.status === "failed" ? (
                <Button
                  color="inherit"
                  size="small"
                  onClick={() => void submitCatalogPayload(submissionState.payload)}
                  sx={{ minHeight: 44, fontWeight: 800, textTransform: "none" }}
                >
                  {copy.retry}
                </Button>
              ) : undefined
            }
          >
            {submissionNotice.text}
          </Alert>
        ) : null}

        <Stack direction={{ xs: "column", md: "row" }} spacing={1.2}>
          <TextField
            fullWidth
            label={copy.name}
            size={compact ? "small" : "medium"}
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
          />
          <TextField
            fullWidth
            select
            label={copy.category}
            size={compact ? "small" : "medium"}
            value={form.category}
            onChange={(event) =>
              setForm((current) => ({ ...current, category: event.target.value }))
            }
          >
            <MenuItem value="">{copy.categoryCustom}</MenuItem>
            {categoryOptions.map((option) => (
              <MenuItem key={option.key} value={option.key}>
                {option.label}
              </MenuItem>
            ))}
          </TextField>
        </Stack>

        <Button
          variant="text"
          onClick={() => setShowOptionalDetails((current) => !current)}
          sx={{ alignSelf: "flex-start", minHeight: 44, maxWidth: "100%", whiteSpace: "normal", textTransform: "none", fontWeight: 800, px: 0 }}
        >
          {showOptionalDetails ? copy.hideOptionalDetails : copy.optionalDetails}
        </Button>

        <Collapse in={showOptionalDetails} timeout="auto" unmountOnExit>
          <Stack direction={{ xs: "column", md: "row" }} spacing={1.2}>
            <TextField
              fullWidth
              label={copy.brand}
              size={compact ? "small" : "medium"}
              value={form.brand}
              onChange={(event) =>
                setForm((current) => ({ ...current, brand: event.target.value }))
              }
            />
            <TextField
              fullWidth
              label={copy.barcode}
              size={compact ? "small" : "medium"}
              value={form.barcode}
              onChange={(event) =>
                setForm((current) => ({ ...current, barcode: event.target.value }))
              }
              slotProps={{
                htmlInput: {
                  inputMode: "numeric",
                  pattern: "[0-9]*",
                },
              }}
            />
            <TextField
              fullWidth
              label={copy.imageUrl}
              size={compact ? "small" : "medium"}
              value={form.imageUrl}
              onChange={(event) =>
                setForm((current) => ({ ...current, imageUrl: event.target.value }))
              }
            />
          </Stack>
        </Collapse>

        <Stack direction={{ xs: "column", md: "row" }} spacing={1.2}>
          <TextField
            fullWidth
            type="text"
            label={copy.calories}
            size={compact ? "small" : "medium"}
            value={form.calories}
            onFocus={(event) => selectInputValue(event.target)}
            onClick={(event) => selectInputValue(event.currentTarget)}
            slotProps={{ htmlInput: { inputMode: "decimal", enterKeyHint: "next" } }}
            onChange={(event) =>
              setForm((current) => ({ ...current, calories: event.target.value }))
            }
          />
          <TextField
            fullWidth
            type="text"
            label={copy.protein}
            size={compact ? "small" : "medium"}
            value={form.protein}
            onFocus={(event) => selectInputValue(event.target)}
            onClick={(event) => selectInputValue(event.currentTarget)}
            slotProps={{ htmlInput: { inputMode: "decimal", enterKeyHint: "next" } }}
            onChange={(event) =>
              setForm((current) => ({ ...current, protein: event.target.value }))
            }
          />
          <TextField
            fullWidth
            type="text"
            label={copy.fat}
            size={compact ? "small" : "medium"}
            value={form.fat}
            onFocus={(event) => selectInputValue(event.target)}
            onClick={(event) => selectInputValue(event.currentTarget)}
            slotProps={{ htmlInput: { inputMode: "decimal", enterKeyHint: "next" } }}
            onChange={(event) => setForm((current) => ({ ...current, fat: event.target.value }))}
          />
          <TextField
            fullWidth
            type="text"
            label={copy.carbs}
            size={compact ? "small" : "medium"}
            value={form.carbs}
            onFocus={(event) => selectInputValue(event.target)}
            onClick={(event) => selectInputValue(event.currentTarget)}
            slotProps={{ htmlInput: { inputMode: "decimal", enterKeyHint: "done" } }}
            onChange={(event) =>
              setForm((current) => ({ ...current, carbs: event.target.value }))
            }
          />
        </Stack>

        <Button
          variant="contained"
          disabled={!canSubmit || submissionState.status === "submitting"}
          onClick={() => {
            void handleSubmit();
          }}
          sx={{
            alignSelf: { xs: "stretch", sm: "flex-start" },
            textTransform: "none",
            fontWeight: 700,
            minHeight: 44,
          }}
        >
          {copy.submit}
        </Button>

        {lookupReady && duplicatesQuery.isError && <Alert severity="warning" action={<Button onClick={() => void duplicatesQuery.refetch()} sx={{ minHeight: 44 }}>{copy.retry}</Button>}>{copy.duplicatesUnavailable}</Alert>}
        {duplicates.length > 0 && (
          <Stack spacing={1}>
            <Typography sx={{ fontWeight: 700 }}>{copy.duplicates}</Typography>
            <Alert severity="info">{copy.duplicateAssistant}</Alert>
            <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
              {duplicates.map((item) => (
                <Chip key={item.id} label={item.name} variant="outlined" />
              ))}
            </Stack>
          </Stack>
        )}

        <Stack spacing={1}>
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center" justifyContent="space-between">
            <Typography sx={{ fontWeight: 700 }}>{copy.ownSubmissions}</Typography>
            {compact ? (
              <Button
                size="small"
                variant="text"
                onClick={() => setShowSubmissions((current) => !current)}
                sx={{ minHeight: 44, maxWidth: "100%", whiteSpace: "normal", textTransform: "none", fontWeight: 800 }}
              >
                {showSubmissions ? copy.hideSubmissions : copy.showSubmissions}
              </Button>
            ) : null}
          </Stack>
          <Collapse in={showSubmissions} timeout="auto" unmountOnExit>
            <Stack spacing={1}>
              {submissions.map((item) => (
                <Paper key={item.id} variant="outlined" sx={{ p: 1.5, borderRadius: 1 }}>
                  <Stack
                    direction="row"
                    spacing={1}
                    justifyContent="space-between"
                    useFlexGap
                    flexWrap="wrap"
                  >
                    <Stack spacing={0.4}>
                      <Typography sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>{item.name}</Typography>
                      <Typography color="text.secondary" variant="body2" sx={{ overflowWrap: "anywhere" }}>
                        {getSubmissionCategoryLabel({ item, categoryOptions, copy })}
                      </Typography>
                    </Stack>
                    <Chip
                      label={getSubmissionStatusLabel(copy, item.status)}
                      color={
                        item.status === "approved"
                          ? "success"
                          : item.status === "rejected"
                            ? "error"
                            : "default"
                      }
                      size="small"
                    />
                  </Stack>
                </Paper>
              ))}
              {ownQuery.isPending ? <Typography role="status" variant="body2">{copy.loading}</Typography> : submissions.length === 0 && !ownQuery.isError ? (
                <Typography color="text.secondary" variant="body2">
                  -
                </Typography>
              ) : null}
            </Stack>
          </Collapse>
        </Stack>
      </Stack>
    </Paper>
  );
};
