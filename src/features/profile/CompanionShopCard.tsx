import { useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Alert, Box, Button, ButtonBase, IconButton, MenuItem, Paper, Stack, TextField, Tooltip, Typography, useMediaQuery } from "@mui/material";
import {
  Activity,
  BarChart3,
  Bell,
  CalendarDays,
  Droplets,
  HeartPulse,
  MessageCircle,
  Salad,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Users,
  RefreshCw,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Pencil,
  type LucideIcon,
} from "lucide-react";
import type { AppDispatch, RootState } from "../../app/store";
import {
  canPurchaseCompanionItem,
  createInitialCompanionState,
  companionShopCatalog,
  getEquippedCompanionItems,
  getOwnedCompanionItems,
  getCompanionKindLabel,
  hasCompanionItem,
  isCompanionItemEquipped,
  type CompanionCatalogItem,
  type CompanionCatalogLocale,
  type CompanionCatalogRarity,
} from "../../companion";
import {
  Companion3DLoadingFallback,
  CompanionAvatar as AssistantAvatar,
} from "@features/assistant-3d";
import { useLanguage } from "../../shared/language";
import { applyCompanionShopSelectionInCloud, refreshCompanionProgressInCloud } from "../companion/companionCloudSync";
import { useCompanionRenderModePreference } from "./useCompanionRenderModePreference";
import { getAssistantDisplayName } from "@features/assistant/assistantDisplayName";
import {
  assistantWorkerTools,
  getAssistantWorkerToolText,
  type AssistantWorkerToolId,
} from "@features/assistant/assistantManifest";

const TEXT_PRIMARY = "text.primary";

const UNCONFIRMED_COMPANION = createInitialCompanionState("1970-01-01T00:00:00.000Z");

const shopCopy = {
  uk: {
    title: "Студія AI-помічника",
    studioNav: { skins: "Скіни", name: "Ім'я та стиль" },
    freeRobots: "Безкоштовна база", collectibleLooks: "Колекційні образи",
    preview: "Попередній перегляд", toolBeltTitle: "Інструменти твого помічника",
    tryInChat: "Чат із поточним помічником", balance: "Монети", ownedCount: "У колекції",
    choose: "Застосувати", buyAndChoose: "Купити та застосувати", equipped: "Активний",
    locked: "Недостатньо монет", owned: "У колекції", available: "Доступно", saving: "Застосовуємо...",
    saveError: "Не вдалося застосувати образ. Спробуйте ще раз.",
    loadError: "Не вдалося завантажити колекцію. Оновіть дані.",
    refresh: "Оновити колекцію", loading: "Завантажуємо колекцію...",
    coins: "монет", freePrice: "безкоштовно", renderModeLoading: "Готую образ",
    category: "Категорія", pagination: "Сторінки колекції", previous: "Попередня сторінка", next: "Наступна сторінка",
    empty: "У цій категорії поки немає доступних образів.",
    filters: { all: "Усі", robot: "Роботи", animal: "Тварини", fantasy: "Фантазія", nature: "Природа", cosmos: "Космос", minimal: "Мінімал", premium: "Преміум" },
    rarity: { common: "Звичайний", rare: "Рідкісний", epic: "Епічний", legendary: "Легендарний" } satisfies Record<CompanionCatalogRarity, string>,
  },
  pl: {
    title: "Studio asystenta AI",
    studioNav: { skins: "Skiny", name: "Imię i styl" },
    freeRobots: "Darmowa baza", collectibleLooks: "Kolekcja wyglądów",
    preview: "Podgląd", toolBeltTitle: "Narzędzia twojego asystenta",
    tryInChat: "Czat z obecnym asystentem", balance: "Monety", ownedCount: "W kolekcji",
    choose: "Zastosuj", buyAndChoose: "Kup i zastosuj", equipped: "Aktywny",
    locked: "Za mało monet", owned: "W kolekcji", available: "Dostępne", saving: "Stosujemy...",
    saveError: "Nie udało się zastosować wyglądu. Spróbuj ponownie.",
    loadError: "Nie udało się wczytać kolekcji. Odśwież dane.",
    refresh: "Odśwież kolekcję", loading: "Wczytujemy kolekcję...",
    coins: "monet", freePrice: "za darmo", renderModeLoading: "Przygotowuję wygląd",
    category: "Kategoria", pagination: "Strony kolekcji", previous: "Poprzednia strona", next: "Następna strona",
    empty: "W tej kategorii nie ma jeszcze dostępnych wyglądów.",
    filters: { all: "Wszystkie", robot: "Roboty", animal: "Zwierzęta", fantasy: "Fantazja", nature: "Natura", cosmos: "Kosmos", minimal: "Minimal", premium: "Premium" },
    rarity: { common: "Zwykły", rare: "Rzadki", epic: "Epicki", legendary: "Legendarny" } satisfies Record<CompanionCatalogRarity, string>,
  },
  en: {
    title: "AI Assistant Studio",
    studioNav: { skins: "Skins", name: "Name and style" },
    freeRobots: "Free base", collectibleLooks: "Collectible looks",
    preview: "Preview", toolBeltTitle: "Your assistant tools",
    tryInChat: "Chat with current assistant", balance: "Coins", ownedCount: "Owned",
    choose: "Apply", buyAndChoose: "Buy and apply", equipped: "Active",
    locked: "Not enough coins", owned: "Owned", available: "Available", saving: "Applying...",
    saveError: "Could not apply the look. Please try again.",
    loadError: "Could not load the collection. Refresh to try again.",
    refresh: "Refresh collection", loading: "Loading collection...",
    coins: "coins", freePrice: "free", renderModeLoading: "Preparing look",
    category: "Category", pagination: "Collection pages", previous: "Previous page", next: "Next page",
    empty: "No looks are available in this category yet.",
    filters: { all: "All", robot: "Robots", animal: "Animals", fantasy: "Fantasy", nature: "Nature", cosmos: "Cosmos", minimal: "Minimal", premium: "Premium" },
    rarity: { common: "Common", rare: "Rare", epic: "Epic", legendary: "Legendary" } satisfies Record<CompanionCatalogRarity, string>,
  },
} as const;

type ShopCopy = (typeof shopCopy)[keyof typeof shopCopy];
type CompanionShopFilter =
  | "all"
  | "robot"
  | "animal"
  | "fantasy"
  | "nature"
  | "cosmos"
  | "minimal"
  | "premium";

const companionShopFilters: CompanionShopFilter[] = [
  "all",
  "robot",
  "animal",
  "fantasy",
  "nature",
  "cosmos",
  "minimal",
  "premium",
];

const cosmosCompanionKinds: string[] = [
  "robot_cosmos",
  "robot_orion",
  "robot_hologram",
  "robot_iris",
  "cosmic_beast",
];

const minimalCompanionKinds: string[] = [
  "robot_minimal",
  "robot_crystal",
  "robot",
  "robot_nova",
  "robot_cyber",
];

const matchesCompanionShopFilter = (
  item: CompanionCatalogItem,
  filter: CompanionShopFilter
) => {
  if (filter === "all") {
    return true;
  }

  if (filter === "cosmos") {
    return Boolean(item.companionKind && cosmosCompanionKinds.includes(item.companionKind));
  }

  if (filter === "minimal") {
    return Boolean(
      item.companionKind && minimalCompanionKinds.includes(item.companionKind)
    );
  }

  return item.category === filter;
};

const assistantToolIcons: Array<{
  key: AssistantWorkerToolId;
  icon: LucideIcon;
  accent: string;
}> = [
  { key: "planning", icon: CalendarDays, accent: "#a855f7" },
  { key: "nutrition", icon: Salad, accent: "#22c55e" },
  { key: "water", icon: Droplets, accent: "#22d3ee" },
  { key: "photo", icon: ScanLine, accent: "#38bdf8" },
  { key: "telegram", icon: MessageCircle, accent: "#0ea5e9" },
  { key: "health", icon: HeartPulse, accent: "#f472b6" },
  { key: "activity", icon: Activity, accent: "#f59e0b" },
  { key: "family", icon: Users, accent: "#fb7185" },
  { key: "reminders", icon: Bell, accent: "#facc15" },
  { key: "chat", icon: MessageCircle, accent: "#38bdf8" },
  { key: "analytics", icon: BarChart3, accent: "#34d399" },
  { key: "safety", icon: ShieldCheck, accent: "#c4b5fd" },
];

const getShopCopy = (locale: CompanionCatalogLocale): ShopCopy => {
  switch (locale) {
    case "pl":
      return shopCopy.pl;
    case "en":
      return shopCopy.en;
    case "uk":
    default:
      return shopCopy.uk;
  }
};

const getCatalogText = (
  values: Record<CompanionCatalogLocale, string>,
  locale: CompanionCatalogLocale
) => {
  switch (locale) {
    case "pl":
      return values.pl;
    case "en":
      return values.en;
    case "uk":
    default:
      return values.uk;
  }
};

const getFilterLabel = (
  filters: Record<CompanionShopFilter, string>,
  filter: CompanionShopFilter
) => {
  switch (filter) {
    case "robot":
      return filters.robot;
    case "animal":
      return filters.animal;
    case "fantasy":
      return filters.fantasy;
    case "nature":
      return filters.nature;
    case "cosmos":
      return filters.cosmos;
    case "minimal":
      return filters.minimal;
    case "premium":
      return filters.premium;
    case "all":
    default:
      return filters.all;
  }
};

const getRarityLabel = (
  rarity: Record<CompanionCatalogRarity, string>,
  value: CompanionCatalogRarity
) => {
  switch (value) {
    case "rare":
      return rarity.rare;
    case "epic":
      return rarity.epic;
    case "legendary":
      return rarity.legendary;
    case "common":
    default:
      return rarity.common;
  }
};

const getToolText = (
  locale: CompanionCatalogLocale,
  key: AssistantWorkerToolId
) =>
  [
    getAssistantWorkerToolText(key, locale, "title"),
    getAssistantWorkerToolText(key, locale, "description"),
  ] as const;

const CompanionShopStudio = ({ userId }: { userId: string | undefined }) => {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const assistant = useSelector((state: RootState) => state.profile.assistant);
  const savedCompanion = useSelector((state: RootState) => state.companion);
  const progressQuery = useQuery({
    queryKey: ["companion-progress", userId], enabled: Boolean(userId), retry: false, staleTime: 30_000,
    queryFn: ({ signal }) => refreshCompanionProgressInCloud(dispatch, { userId: userId! }, signal),
  });
  const canonical = Boolean(userId && savedCompanion.serverUserId === userId && savedCompanion.serverRevision);
  const companion = canonical ? savedCompanion : UNCONFIRMED_COMPANION;
  const [savingItemId, setSavingItemId] = useState<string | null>(null);
  const saving = useRef(false);
  const [saveError, setSaveError] = useState(false);
  const [activeFilter, setActiveFilter] = useState<CompanionShopFilter>("all");
  const [page, setPage] = useState(0);
  const [previewItemId, setPreviewItemId] = useState<string | null>(null);
  const previewRef = useRef<HTMLElement>(null);
  const previewTitleRef = useRef<HTMLHeadingElement>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const wide = useMediaQuery("(min-width: 1200px)");
  const pageSize = wide ? 12 : 6;
  const companionRenderModePreference = useCompanionRenderModePreference();
  const { appLanguage } = useLanguage();
  const locale: CompanionCatalogLocale = appLanguage;
  const copy = getShopCopy(locale);
  const assistantDisplayName = getAssistantDisplayName(assistant.name, appLanguage);
  const equippedItems = getEquippedCompanionItems(companion);
  const ownedItems = getOwnedCompanionItems(companion);
  const activePreview = equippedItems.find((item) => item.slot === "companion") ??
    companionShopCatalog.find((item) => item.companionKind === assistant.companionKind) ?? null;
  const availableCatalogItems = useMemo(() => companionShopCatalog.filter((item) => item.available), []);
  const visibleCatalogItems = useMemo(() => availableCatalogItems.filter((item) =>
    matchesCompanionShopFilter(item, activeFilter)), [activeFilter, availableCatalogItems]);
  const pageCount = Math.max(1, Math.ceil(visibleCatalogItems.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const pageItems = visibleCatalogItems.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const focusedPreview = availableCatalogItems.find((item) => item.id === previewItemId) ?? activePreview;
  const owned = Boolean(focusedPreview && hasCompanionItem(companion, focusedPreview.id));
  const equipped = Boolean(canonical && focusedPreview && isCompanionItemEquipped(companion, focusedPreview.id));
  const locked = Boolean(focusedPreview && !owned && !canPurchaseCompanionItem(companion, focusedPreview));
  const price = focusedPreview?.price ?? 0;
  const actionLabel = canonical && !focusedPreview ? copy.equipped : owned || price === 0 ? copy.choose : `${copy.buyAndChoose} · ${price} ${copy.coins}`;
  const selectedStatus = !focusedPreview || equipped ? copy.equipped : owned ? copy.owned : locked ? copy.locked : copy.available;
  const freeBaseCount = availableCatalogItems.filter((item) => item.category === "robot" && item.price === 0).length;
  const collectibleCount = availableCatalogItems.filter((item) => item.category !== "robot" && item.price > 0).length;
  const previewItem = (itemId: string) => {
    setPreviewItemId(itemId);
    setSaveError(false);
    if (!wide) {
      previewRef.current?.scrollIntoView?.({ block: "start" });
      previewTitleRef.current?.focus({ preventScroll: true });
    }
  };

  const handleItemAction = async (item: CompanionCatalogItem) => {
    if (!canonical || saving.current || !item.available || isCompanionItemEquipped(companion, item.id) ||
      (!hasCompanionItem(companion, item.id) && !canPurchaseCompanionItem(companion, item))) return;
    saving.current = true;
    setSavingItemId(item.id);
    setSaveError(false);
    try {
      await applyCompanionShopSelectionInCloud(dispatch, { userId: userId ?? "" }, item);
    } catch {
      setSaveError(true);
    } finally {
      saving.current = false;
      setSavingItemId(null);
    }
  };

  return (
    <Box className="sn-premium-panel" data-companion-shop-studio="true" sx={{ minWidth: 0 }}>
      <Stack spacing={2}>
        <Stack direction="row" useFlexGap flexWrap="wrap" gap={1} alignItems="center" justifyContent="space-between">
          <Stack component="nav" aria-label={copy.title} direction="row" gap={1} useFlexGap flexWrap="wrap">
            <Button component="a" href="#companion-collection" startIcon={<Sparkles size={17} />} aria-current="page">
              {copy.studioNav.skins}
            </Button>
            <Button component={RouterLink} to="/profile#assistant" startIcon={<Pencil size={17} />}>
              {copy.studioNav.name}
            </Button>
          </Stack>
          <Stack direction="row" alignItems="center" spacing={1}>
            <Typography variant="body2" role="status">{copy.balance}: {canonical ? companion.coins : "—"}</Typography>
            <Tooltip title={copy.refresh}><span>
              <IconButton aria-label={copy.refresh} disabled={!userId || progressQuery.isFetching || savingItemId !== null}
                onClick={() => void progressQuery.refetch()}><RefreshCw size={18} /></IconButton>
            </span></Tooltip>
          </Stack>
        </Stack>
        {progressQuery.isError && <Alert severity="warning">{copy.loadError}</Alert>}
        {!canonical && !progressQuery.isError && <Typography role="status" variant="body2" color="text.secondary">{copy.loading}</Typography>}
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "minmax(0, 1fr) minmax(280px, 340px)" }, gap: 2, alignItems: "start" }}>
          <Paper ref={previewRef} component="section" variant="outlined" data-companion-live-preview="true" aria-label={copy.preview}
            sx={{ order: { xs: 0, lg: 1 }, p: 2, minWidth: 0, borderRadius: 1, background: "var(--sn-surface-glass)", borderColor: "var(--sn-border-strong)", scrollMarginTop: "calc(var(--sn-shell-header-height, 64px) + 12px)" }}>
            <Stack spacing={1.5}>
              <Stack direction="row" spacing={1.5} alignItems="center">
                <Box data-companion-preview-art="true" sx={{ width: 104, height: 144, flex: "0 0 104px", display: "grid", placeItems: "center" }}>
                  <AssistantAvatar name={assistantDisplayName} variant={focusedPreview?.companionKind ?? assistant.companionKind}
                    mood={equipped ? "celebrate" : "coach"} size={88}
                    renderMode={companionRenderModePreference.value}
                    loadingFallback={<Companion3DLoadingFallback label={copy.renderModeLoading} size={88} />}
                    on3dLoadError={companionRenderModePreference.mark3dRuntimeError} active />
                </Box>
                <Stack spacing={0.7} sx={{ minWidth: 0 }}>
                  <Typography variant="caption" color="text.secondary">{copy.preview}</Typography>
                  <Typography ref={previewTitleRef} component="h2" tabIndex={-1} aria-live="polite" variant="subtitle1" sx={{ fontWeight: 800, overflowWrap: "anywhere" }}>
                    {focusedPreview ? getCatalogText(focusedPreview.title, locale) : getCompanionKindLabel(assistant.companionKind, locale)}
                  </Typography>
                  {canonical && <Typography variant="body2" color={equipped ? "success.main" : "text.secondary"} role="status">
                    {selectedStatus}{locked ? ` · ${price} ${copy.coins}` : ""}
                  </Typography>}
                </Stack>
              </Stack>
              {focusedPreview && <Stack spacing={0.75} data-companion-preview-details="true" sx={{ minWidth: 0 }}>
                <Typography component="span" variant="caption" sx={{ color: "text.primary", fontWeight: 700, overflowWrap: "anywhere" }}>
                  {getCatalogText(focusedPreview.tagLabel, locale)}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
                  {getCatalogText(focusedPreview.description, locale)}
                </Typography>
              </Stack>}
              {saveError && <Alert severity="error">{copy.saveError}</Alert>}
              <Button variant="contained" disabled={!canonical || savingItemId !== null || equipped || locked || !focusedPreview}
                onClick={() => { if (focusedPreview) void handleItemAction(focusedPreview); }}
                data-companion-confirm="true" sx={{ minHeight: 64, whiteSpace: "normal", "&.Mui-disabled": { background: "var(--sn-surface-elevated)", color: "text.secondary", border: "1px solid var(--sn-border-soft)" } }}>
                {savingItemId ? copy.saving : equipped ? copy.equipped : actionLabel}
              </Button>
              {canonical && activePreview && !equipped && <Typography variant="caption" color="text.secondary" data-companion-active-look="true">
                {copy.equipped}: {getCatalogText(activePreview.title, locale)}
              </Typography>}
              <Button variant="text" startIcon={<MessageCircle size={17} />} onClick={() => navigate("/coach?section=chat")}
                sx={{ minHeight: 44, whiteSpace: "normal" }}>{copy.tryInChat}</Button>
            </Stack>
          </Paper>

          <Box component="section" id="companion-collection" aria-label={copy.studioNav.skins} sx={{ order: { xs: 1, lg: 0 }, minWidth: 0, scrollMarginTop: "calc(var(--sn-shell-header-height, 64px) + 12px)" }}>
            <Stack spacing={1.5}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} alignItems={{ xs: "stretch", sm: "center" }} justifyContent="space-between">
                <Box sx={{ minWidth: 0 }}>
                  <Typography component="h2" variant="subtitle1" sx={{ fontWeight: 800 }}>{copy.studioNav.skins}</Typography>
                  <Typography variant="caption" color="text.secondary" data-companion-shop-collection-summary="true">
                    {copy.freeRobots}: {freeBaseCount} · {copy.collectibleLooks}: {collectibleCount} · {copy.ownedCount}: {canonical ? ownedItems.length : "—"}
                  </Typography>
                </Box>
                <TextField select size="small" label={copy.category} value={activeFilter} disabled={savingItemId !== null}
                  onChange={(event) => { setActiveFilter(event.target.value as CompanionShopFilter); setPage(0); }}
                  sx={{ minWidth: { xs: 0, sm: 180 }, "& .MuiInputBase-root": { minHeight: 44 } }}>
                  {companionShopFilters.map((filter) => <MenuItem key={filter} value={filter}>{getFilterLabel(copy.filters, filter)}</MenuItem>)}
                </TextField>
              </Stack>
              <Box data-companion-shop-collection="true" sx={{ display: "grid", gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(3, minmax(0, 1fr))", lg: "repeat(4, minmax(0, 1fr))" }, gap: 1 }}>
                {pageItems.map((item) => {
                  const isFocused = focusedPreview?.id === item.id;
                  const isEquipped = canonical && isCompanionItemEquipped(companion, item.id);
                  const isOwned = canonical && hasCompanionItem(companion, item.id);
                  return (
                    <ButtonBase key={item.id} data-companion-preview={item.id} aria-pressed={isFocused}
                      aria-label={`${copy.preview}: ${getCatalogText(item.title, locale)}`}
                      disabled={savingItemId !== null}
                      onClick={() => previewItem(item.id)}
                      sx={{ display: "flex", flexDirection: "column", alignItems: "stretch", gap: 0.5, minWidth: 0, minHeight: 196, p: 1, borderRadius: 1,
                        border: "1px solid", borderColor: isFocused ? "var(--sn-accent)" : "var(--sn-border-soft)", background: isFocused ? "var(--sn-accent-soft)" : "var(--sn-surface-glass)",
                        color: TEXT_PRIMARY, textAlign: "left", "&.Mui-focusVisible": { outline: "2px solid var(--sn-accent)", outlineOffset: 2 } }}>
                      <Box sx={{ height: 96, display: "grid", placeItems: "center", width: "100%" }}>
                        <AssistantAvatar name={getCatalogText(item.title, locale)} variant={item.companionKind ?? assistant.companionKind}
                          mood={isEquipped ? "celebrate" : "happy"} size={56} active={isEquipped || isFocused} />
                      </Box>
                      <Typography component="span" variant="body2" sx={{ fontWeight: 800, minHeight: 36, lineHeight: "18px", overflowWrap: "anywhere" }}>
                        {getCatalogText(item.title, locale)}
                      </Typography>
                      <Typography component="span" variant="caption" color="text.secondary">
                        {isEquipped ? copy.equipped : isOwned ? copy.owned : getRarityLabel(copy.rarity, item.rarity)}
                      </Typography>
                      <Typography component="span" variant="caption" sx={{ color: TEXT_PRIMARY, fontWeight: 700 }}>
                        {item.price === 0 ? copy.freePrice : `${item.price} ${copy.coins}`}
                      </Typography>
                    </ButtonBase>
                  );
                })}
              </Box>
              {pageItems.length === 0 && <Typography color="text.secondary" role="status">{copy.empty}</Typography>}
              <Stack component="nav" aria-label={copy.pagination} direction="row" justifyContent="space-between" alignItems="center" sx={{ minHeight: 44 }}>
                <Tooltip title={copy.previous}><span><IconButton aria-label={copy.previous} disabled={currentPage === 0 || savingItemId !== null}
                  onClick={() => setPage(currentPage - 1)}><ChevronLeft size={20} /></IconButton></span></Tooltip>
                <Typography variant="body2" color="text.secondary" role="status" aria-live="polite" sx={{ textAlign: "center" }}>
                  {visibleCatalogItems.length ? `${currentPage * pageSize + 1}–${Math.min((currentPage + 1) * pageSize, visibleCatalogItems.length)} / ${visibleCatalogItems.length}` : "0 / 0"}
                </Typography>
                <Tooltip title={copy.next}><span><IconButton aria-label={copy.next} disabled={currentPage >= pageCount - 1 || savingItemId !== null}
                  onClick={() => setPage(currentPage + 1)}><ChevronRight size={20} /></IconButton></span></Tooltip>
              </Stack>
            </Stack>
          </Box>
        </Box>
        <Box component="details" onToggle={(event) => setToolsOpen(event.currentTarget.open)}
          data-companion-shop-capabilities="true" sx={{ borderTop: "1px solid var(--sn-border-soft)", "&[open] > summary svg": { transform: "rotate(180deg)" } }}>
          <Box component="summary" sx={{ minHeight: 44, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, cursor: "pointer", listStyle: "none", "&::-webkit-details-marker": { display: "none" }, "&:focus-visible": { outline: "2px solid var(--sn-accent)", outlineOffset: 2 } }}>
            <Typography variant="body2">{copy.toolBeltTitle}</Typography><ChevronDown size={18} />
          </Box>
          <Box>
            {toolsOpen && <Box data-companion-shop-tool-rail="true" sx={{ display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(3, minmax(0, 1fr))" }, gap: 1 }}>
              {assistantWorkerTools.map((tool) => {
                const ToolIcon = assistantToolIcons.find((item) => item.key === tool.id)?.icon ?? Sparkles;
                const [title] = getToolText(locale, tool.id);
                return <Button key={tool.id} component={RouterLink} to={tool.route} startIcon={<ToolIcon size={17} />}
                  sx={{ minHeight: 44, justifyContent: "flex-start", whiteSpace: "normal", color: TEXT_PRIMARY }}>{title}</Button>;
              })}
            </Box>}
          </Box>
        </Box>
      </Stack>
    </Box>
  );
};

const CompanionShopCard = () => {
  const userId = useSelector((state: RootState) => state.auth.user?.id);
  return <CompanionShopStudio key={userId ?? "signed-out"} userId={userId} />;
};

export default CompanionShopCard;
