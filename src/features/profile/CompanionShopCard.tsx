import { useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Alert, Box, Button, Chip, IconButton, Paper, Stack, Tooltip, Typography } from "@mui/material";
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
  type LucideIcon,
} from "lucide-react";
import type { AppDispatch, RootState } from "../../app/store";
import {
  canPurchaseCompanionItem,
  createInitialCompanionState,
  companionShopCatalog,
  getEquippedCompanionItems,
  getOwnedCompanionItems,
  hasCompanionItem,
  isCompanionItemEquipped,
  type CompanionCatalogCategory,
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

const COLLECTION_ACTION_BACKGROUND = "rgba(229,249,255,0.08)";
const COLLECTION_HIGHLIGHT_COLOR = "rgba(229,249,255,0.16)";
const UNCONFIRMED_COMPANION = createInitialCompanionState("1970-01-01T00:00:00.000Z");

const shopCopy = {
  uk: {
    title: "Студія AI-помічника",
    subtitle:
      "Обери зовнішність, характер руху й настрій. Це той самий Smart Nutrition AI: змінюється образ, а пам'ять, навички й інструменти залишаються єдиними.",
    sameBrain:
      "Один помічник у застосунку й Telegram: харчування, вода, здоров'я, родина, задачі, нагадування, фото й AI-чат.",
    studioEyebrow: "Жива колекція",
    studioTitle: "Образи, які хочеться збирати",
    studioSubtitle:
      "Роботи безкоштовні, тварини й фентезі відкриваються як косметична колекція без pay-to-win.",
    freeRobots: "Безкоштовна база",
    collectibleLooks: "Колекційні образи",
    preview: "Живий попередній перегляд",
    previewHint: "Наведи або вибери образ, щоб побачити, як він поводиться.",
    currentSelection: "Зараз у фокусі",
    studioNav: {
      skins: "Скіни",
      name: "Ім'я та стиль",
      voice: "Голос",
      personality: "Особистість",
      greeting: "Привітання",
      motion: "Анімації",
      themes: "Теми",
      premium: "Преміум-скіни",
      helpTitle: "Як це працює?",
      helpBody: "Образ змінює зовнішність, але мозок, пам'ять і всі інструменти залишаються тими самими.",
    },
    toolBeltTitle: "Інструменти твого помічника",
    toolBeltSubtitle:
      "Скін не урізає можливості. Помічник усе одно працює з планами, водою, їжею, здоров'ям, сім'єю й нагадуваннями.",
    tryInChat: "Спробувати в чаті",
    balance: "Монети",
    equippedCount: "Вибрано",
    ownedCount: "Куплено",
    choose: "Вибрати",
    buyAndChoose: "Купити",
    equipped: "Активний",
    locked: "Не вистачає",
    owned: "Куплено",
    available: "Доступно",
    saving: "Зберігаю...",
    saveError: "Не вдалося зберегти образ у хмарі. Спробуйте ще раз.",
    refresh: "Оновити прогрес",
    loading: "Завантаження прогресу",
    coins: "монет",
    profileLook: "Образ із профілю",
    freePrice: "безкоштовно",
    renderModeLoading: "Готую образ",
    filters: {
      all: "Усі",
      robot: "Роботи",
      animal: "Тварини",
      fantasy: "Фантазія",
      nature: "Природа",
      cosmos: "Космос",
      minimal: "Мінімал",
      premium: "Преміум",
    },
    rarity: {
      common: "Звичайний",
      rare: "Рідкісний",
      epic: "Епічний",
      legendary: "Легендарний",
    } satisfies Record<CompanionCatalogRarity, string>,
    categories: {
      robot: "Роботи",
      animal: "Тварини",
      fantasy: "Фентезі",
      nature: "Природа",
      outfit: "Одяг",
      emotion: "Емоція",
      accessory: "Аксесуар",
      animation: "Анімація",
      premium: "Преміум образ",
      seasonal: "Сезонний образ",
    } satisfies Record<CompanionCatalogCategory, string>,
  },
  pl: {
    title: "Studio asystenta AI",
    subtitle:
      "Wybierz wygląd, ruch i nastrój. To ten sam Smart Nutrition AI: zmienia się tylko obraz, a pamięć, umiejętności i narzędzia zostają wspólne.",
    sameBrain:
      "Jeden asystent w aplikacji i Telegramie: jedzenie, woda, zdrowie, rodzina, zadania, przypomnienia, zdjęcia i AI chat.",
    studioEyebrow: "Żywa kolekcja",
    studioTitle: "Wyglądy, które chce się zbierać",
    studioSubtitle:
      "Roboty są darmowe, zwierzęta i fantazja otwierają się jako kosmetyczna kolekcja bez pay-to-win.",
    freeRobots: "Darmowa baza",
    collectibleLooks: "Kolekcja wyglądów",
    preview: "Żywy podgląd",
    previewHint: "Najedź albo wybierz wygląd, żeby zobaczyć, jak się zachowuje.",
    currentSelection: "Teraz w fokusie",
    studioNav: {
      skins: "Skiny",
      name: "Imię i styl",
      voice: "Głos",
      personality: "Osobowość",
      greeting: "Powitanie",
      motion: "Animacje",
      themes: "Motywy",
      premium: "Skiny premium",
      helpTitle: "Jak to działa?",
      helpBody: "Wygląd zmienia postać, ale mózg, pamięć i wszystkie narzędzia zostają te same.",
    },
    toolBeltTitle: "Narzędzia twojego asystenta",
    toolBeltSubtitle:
      "Skin nie ogranicza możliwości. Asystent nadal pracuje z planami, wodą, jedzeniem, zdrowiem, rodziną i przypomnieniami.",
    tryInChat: "Spróbuj w czacie",
    balance: "Monety",
    equippedCount: "Wybrane",
    ownedCount: "Kupione",
    choose: "Wybierz",
    buyAndChoose: "Kup",
    equipped: "Aktywny",
    locked: "Za mało",
    owned: "Kupione",
    available: "Dostępne",
    saving: "Zapisuję...",
    saveError: "Nie udało się zapisać wyglądu w chmurze. Spróbuj ponownie.",
    refresh: "Odśwież postęp",
    loading: "Ładowanie postępu",
    coins: "monet",
    profileLook: "Wygląd z profilu",
    freePrice: "za darmo",
    renderModeLoading: "Przygotowuję wygląd",
    filters: {
      all: "Wszystkie",
      robot: "Roboty",
      animal: "Zwierzęta",
      fantasy: "Fantazja",
      nature: "Natura",
      cosmos: "Kosmos",
      minimal: "Minimal",
      premium: "Premium",
    },
    rarity: {
      common: "Zwykły",
      rare: "Rzadki",
      epic: "Epicki",
      legendary: "Legendarny",
    } satisfies Record<CompanionCatalogRarity, string>,
    categories: {
      robot: "Roboty",
      animal: "Zwierzęta",
      fantasy: "Fantazja",
      nature: "Natura",
      outfit: "Ubranie",
      emotion: "Emocja",
      accessory: "Akcesorium",
      animation: "Animacja",
      premium: "Wygląd premium",
      seasonal: "Wygląd sezonowy",
    } satisfies Record<CompanionCatalogCategory, string>,
  },
  en: {
    title: "AI Assistant Studio",
    subtitle:
      "Choose the look, motion, and mood. It is the same Smart Nutrition AI: only the appearance changes while memory, skills, and tools stay unified.",
    sameBrain:
      "One assistant in the app and Telegram: food, water, health, family, tasks, reminders, photos, and AI chat.",
    studioEyebrow: "Living collection",
    studioTitle: "Looks people actually want to collect",
    studioSubtitle:
      "Robots are free, while animals and fantasy looks unlock as cosmetic collection pieces without pay-to-win.",
    freeRobots: "Free base",
    collectibleLooks: "Collectible looks",
    preview: "Live preview",
    previewHint: "Hover or select a look to see how it behaves.",
    currentSelection: "Now in focus",
    studioNav: {
      skins: "Skins",
      name: "Name and style",
      voice: "Voice",
      personality: "Personality",
      greeting: "Greeting",
      motion: "Animations",
      themes: "Themes",
      premium: "Premium skins",
      helpTitle: "How it works",
      helpBody: "The look changes appearance, while brain, memory, and every tool stay the same.",
    },
    toolBeltTitle: "Your assistant tools",
    toolBeltSubtitle:
      "The skin never limits capability. The assistant still works with plans, water, food, health, family, and reminders.",
    tryInChat: "Try in chat",
    balance: "Coins",
    equippedCount: "Equipped",
    ownedCount: "Owned",
    choose: "Equip",
    buyAndChoose: "Buy",
    equipped: "Active",
    locked: "Not enough",
    owned: "Owned",
    available: "Available",
    saving: "Saving...",
    saveError: "Could not save the look to cloud. Try again.",
    refresh: "Refresh progress",
    loading: "Loading progress",
    coins: "coins",
    profileLook: "Profile look",
    freePrice: "free",
    renderModeLoading: "Preparing look",
    filters: {
      all: "All",
      robot: "Robots",
      animal: "Animals",
      fantasy: "Fantasy",
      nature: "Nature",
      cosmos: "Cosmos",
      minimal: "Minimal",
      premium: "Premium",
    },
    rarity: {
      common: "Common",
      rare: "Rare",
      epic: "Epic",
      legendary: "Legendary",
    } satisfies Record<CompanionCatalogRarity, string>,
    categories: {
      robot: "Robots",
      animal: "Animals",
      fantasy: "Fantasy",
      nature: "Nature",
      outfit: "Outfit",
      emotion: "Emotion",
      accessory: "Accessory",
      animation: "Animation",
      premium: "Premium look",
      seasonal: "Seasonal look",
    } satisfies Record<CompanionCatalogCategory, string>,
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

const previewOrbitItems: Array<{
  key: AssistantWorkerToolId;
  x: number;
  y: number;
}> = [
  { key: "planning", x: 4, y: 4 },
  { key: "nutrition", x: 61, y: 8 },
  { key: "water", x: 0, y: 38 },
  { key: "health", x: 70, y: 39 },
  { key: "family", x: 7, y: 70 },
  { key: "reminders", x: 64, y: 73 },
  { key: "chat", x: 32, y: 0 },
  { key: "analytics", x: 35, y: 82 },
  { key: "safety", x: 78, y: 4 },
] as const;

const softChipSx = {
  color: "#e5f9ff",
  borderColor: "rgba(229,249,255,0.22)",
};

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

const getStatusTone = ({
  isEquipped,
  isLocked,
}: {
  isEquipped: boolean;
  isLocked: boolean;
}) => {
  if (isEquipped) {
    return "success";
  }

  if (isLocked) {
    return "warning";
  }

  return "default";
};

const CompanionShopCard = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const profile = useSelector((state: RootState) => state.profile);
  const assistant = profile.assistant;
  const userId = useSelector((state: RootState) => state.auth.user?.id);
  const savedCompanion = useSelector((state: RootState) => state.companion);
  const progressQuery = useQuery({ queryKey: ["companion-progress", userId], enabled: Boolean(userId), retry: false, staleTime: 30_000,
    queryFn: ({ signal }) => refreshCompanionProgressInCloud(dispatch, { userId: userId! }, signal) });
  const canonical = Boolean(userId && savedCompanion.serverUserId === userId && savedCompanion.serverRevision);
  const companion = canonical ? savedCompanion : UNCONFIRMED_COMPANION;
  const [savingItemId, setSavingItemId] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<CompanionShopFilter>("all");
  const [previewItemId, setPreviewItemId] = useState<string | null>(null);
  const companionRenderModePreference = useCompanionRenderModePreference();
  const { appLanguage } = useLanguage();
  const locale: CompanionCatalogLocale = appLanguage;
  const copy = getShopCopy(locale);
  const assistantDisplayName = getAssistantDisplayName(assistant.name, appLanguage);
  const equippedItems = useMemo(
    () => getEquippedCompanionItems(companion),
    [companion]
  );
  const ownedItems = useMemo(
    () => getOwnedCompanionItems(companion),
    [companion]
  );
  const activePreview =
    equippedItems.find((item) => item.slot === "companion") ??
    companionShopCatalog.find((item) => item.companionKind === assistant.companionKind) ??
    null;
  const availableCatalogItems = useMemo(
    () => companionShopCatalog.filter((item) => item.available),
    []
  );
  const visibleCatalogItems = useMemo(
    () =>
      availableCatalogItems.filter((item) =>
        matchesCompanionShopFilter(item, activeFilter)
      ),
    [activeFilter, availableCatalogItems]
  );
  const freeBaseCount = availableCatalogItems.filter(
    (item) => item.category === "robot" && item.price === 0
  ).length;
  const collectibleCount = availableCatalogItems.filter(
    (item) => item.category !== "robot" && item.price > 0
  ).length;
  const focusedPreview =
    availableCatalogItems.find((item) => item.id === previewItemId) ?? activePreview;
  const focusedPreviewOwned = focusedPreview
    ? hasCompanionItem(companion, focusedPreview.id)
    : false;
  const focusedPreviewEquipped = focusedPreview
    ? isCompanionItemEquipped(companion, focusedPreview.id)
    : false;
  const focusedPreviewCanBuy = focusedPreview
    ? canPurchaseCompanionItem(companion, focusedPreview)
    : false;
  const focusedPreviewLocked =
    Boolean(focusedPreview?.available) && !focusedPreviewOwned && !focusedPreviewCanBuy;
  const focusedPreviewIsFree = (focusedPreview?.price ?? 0) === 0;
  const focusedPreviewActionLabel =
    focusedPreviewOwned || focusedPreviewIsFree ? copy.choose : copy.buyAndChoose;
  const focusedPreviewStatus = focusedPreviewEquipped
    ? copy.equipped
    : focusedPreviewOwned
      ? copy.owned
      : focusedPreviewLocked
        ? copy.locked
        : copy.available;

  const handleItemAction = async (item: CompanionCatalogItem) => {
    const isOwned = hasCompanionItem(companion, item.id);
    const canBuy = canPurchaseCompanionItem(companion, item);

    if (
      !canonical ||
      savingItemId !== null ||
      !item.available ||
      isCompanionItemEquipped(companion, item.id)
    ) {
      return;
    }

    if (!isOwned && !canBuy) {
      return;
    }

    setSavingItemId(item.id);
    setSaveError(null);

    try {
      await applyCompanionShopSelectionInCloud(
        dispatch,
        {
          userId: userId ?? "",
        },
        item
      );
    } catch {
      setSaveError(copy.saveError);
    } finally {
      setSavingItemId(null);
    }
  };
  return (
    <Paper
      elevation={0}
      className="sn-premium-panel"
      data-companion-shop-studio="true"
      sx={{
        p: { xs: 1, md: 3 },
        borderRadius: 1,
        overflow: "hidden",
        border: "1px solid rgba(34, 211, 238, 0.22)",
        color: "#e5f9ff",
        background:
          "linear-gradient(115deg, rgba(34,211,238,0.08) 0 1px, transparent 1px 128px), linear-gradient(145deg, #020617 0%, #071322 46%, #061f1b 100%)",
        "body[data-sn-color-mode='light'] &.MuiPaper-root": {
          backgroundColor: "#020617",
          backgroundImage: "none",
          "& .MuiPaper-root": {
            backgroundColor: "#0b1924",
            backgroundImage: "none",
          },
          "& .MuiChip-colorDefault": {
            color: "#e5f9ff",
            backgroundColor: "rgba(229,249,255,0.1)",
          },
        },
      }}
    >
      <Stack spacing={{ xs: 1.2, md: 2.5 }}>
        <Stack
          direction={{ xs: "column", md: "row" }}
          spacing={{ xs: 1, md: 1.5 }}
          justifyContent="space-between"
          alignItems={{ xs: "flex-start", md: "center" }}
        >
          <Stack spacing={{ xs: 0.3, md: 0.8 }} sx={{ maxWidth: 780 }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <Sparkles size={18} color="#67e8f9" />
              <Typography
                variant="overline"
                sx={{ color: "#67e8f9", fontWeight: 900, letterSpacing: 0 }}
              >
                {copy.studioEyebrow}
              </Typography>
            </Stack>
            <Typography
              component="h2"
              variant="h5"
              sx={{ fontWeight: 950, fontSize: { xs: 18, md: 24 } }}
            >
              {copy.title}
            </Typography>
            <Typography
              sx={{
                color: "rgba(229,249,255,0.78)",
                display: { xs: "none", md: "block" },
              }}
            >
              {copy.subtitle}
            </Typography>
            <Typography
              variant="body2"
              sx={{ color: "#a7f3d0", fontWeight: 900, display: { xs: "none", md: "block" } }}
            >
              {copy.sameBrain}
            </Typography>
          </Stack>
          <Stack
            direction="row"
            spacing={1}
            useFlexGap
            flexWrap={{ xs: "nowrap", sm: "wrap" }}
            sx={{
              maxWidth: "100%",
              overflowX: { xs: "auto", sm: "visible" },
              scrollbarWidth: "none",
              "&::-webkit-scrollbar": { display: "none" },
            }}
          >
            <Tooltip title={copy.refresh}><span><IconButton aria-label={copy.refresh} disabled={!userId || progressQuery.isFetching || savingItemId !== null} onClick={() => void progressQuery.refetch()}><RefreshCw size={18} /></IconButton></span></Tooltip>
            <Chip label={`${copy.balance}: ${canonical ? companion.coins : "..."}`} color="primary" size="small" />
            <Chip
              label={`${copy.equippedCount}: ${companion.equippedItemIds.length}`}
              variant="outlined"
              size="small"
              sx={softChipSx}
            />
            <Chip
              label={`${copy.ownedCount}: ${ownedItems.length}`}
              variant="outlined"
              size="small"
              sx={softChipSx}
            />
          </Stack>
        </Stack>

        {progressQuery.isFetching && <Typography role="status" variant="body2">{copy.loading}</Typography>}
        {progressQuery.isError && <Alert severity="warning">{copy.saveError}</Alert>}
        {saveError ? (
          <Typography color="error" variant="body2" sx={{ fontWeight: 800 }}>
            {saveError}
          </Typography>
        ) : null}

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "minmax(0, 1fr)",
              lg: "190px minmax(0, 0.98fr) minmax(0, 1.02fr)",
            },
            gap: 2,
            alignItems: "start",
          }}
        >
          <Paper
            variant="outlined"
            data-companion-shop-studio-nav="true"
            sx={{
              p: 1.25,
              borderRadius: 1,
              borderColor: "rgba(139, 92, 246, 0.28)",
              color: "inherit",
              background:
                "linear-gradient(160deg, rgba(17,24,39,0.84), rgba(15,23,42,0.52))",
              display: { xs: "none", lg: "block" },
            }}
          >
            <Stack spacing={1}>
              {[
                { key: "skins", Icon: Sparkles },
                { key: "name", Icon: MessageCircle },
                { key: "voice", Icon: Bell },
                { key: "personality", Icon: HeartPulse },
                { key: "greeting", Icon: MessageCircle },
                { key: "motion", Icon: Activity },
                { key: "themes", Icon: Droplets },
              ].map(({ key, Icon }, index) => (
                <Box
                  key={key}
                  sx={{
                    px: 1.15,
                    py: 1,
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    borderRadius: 1,
                    border:
                      index === 0
                        ? "1px solid rgba(168,85,247,0.58)"
                        : "1px solid transparent",
                    color: index === 0 ? "#d8b4fe" : "rgba(229,249,255,0.74)",
                    background:
                      index === 0
                        ? "linear-gradient(90deg, rgba(88,28,135,0.52), rgba(14,165,233,0.08))"
                        : "transparent",
                  }}
                >
                  <Icon size={17} />
                  <Typography variant="body2" sx={{ fontWeight: 900 }}>
                    {copy.studioNav[key as keyof typeof copy.studioNav]}
                  </Typography>
                </Box>
              ))}
              <Box
                sx={{
                  mt: 1,
                  p: 1.25,
                  borderRadius: 1,
                  border: "1px solid rgba(251,191,36,0.24)",
                  background: "rgba(251,191,36,0.08)",
                }}
              >
                <Stack spacing={0.8}>
                  <Stack direction="row" spacing={0.8} alignItems="center">
                    <Sparkles size={17} color="#facc15" />
                    <Typography variant="body2" sx={{ fontWeight: 950 }}>
                      {copy.studioNav.premium}
                    </Typography>
                  </Stack>
                  <Typography variant="caption" sx={{ color: "rgba(229,249,255,0.65)" }}>
                    {copy.collectibleLooks}
                  </Typography>
                </Stack>
              </Box>
              <Box
                sx={{
                  mt: 1,
                  p: 1.25,
                  borderRadius: 1,
                  border: "1px solid rgba(34,211,238,0.2)",
                  background: "rgba(34,211,238,0.06)",
                }}
              >
                <Typography variant="body2" sx={{ fontWeight: 950 }}>
                  {copy.studioNav.helpTitle}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{ color: "rgba(229,249,255,0.64)", lineHeight: 1.35 }}
                >
                  {copy.studioNav.helpBody}
                </Typography>
              </Box>
            </Stack>
          </Paper>

          <Paper
            variant="outlined"
            sx={{
              p: { xs: 1, md: 2.5 },
              borderRadius: 1,
              borderColor: "rgba(34, 211, 238, 0.2)",
              color: "inherit",
              background:
                "linear-gradient(155deg, rgba(15,23,42,0.82), rgba(8,47,73,0.42))",
            }}
          >
            <Stack spacing={{ xs: 1, md: 2 }}>
              <Stack spacing={0.35}>
                <Typography sx={{ fontWeight: 950 }}>
                  {copy.studioTitle}
                </Typography>
                <Typography
                  variant="body2"
                  sx={{ color: "rgba(229,249,255,0.7)", display: { xs: "none", md: "block" } }}
                >
                  {copy.studioSubtitle}
                </Typography>
              </Stack>

              <Stack
                data-companion-shop-collection-summary="true"
                direction="row"
                spacing={1}
                useFlexGap
                flexWrap={{ xs: "nowrap", sm: "wrap" }}
                sx={{
                  overflowX: { xs: "auto", sm: "visible" },
                  scrollbarWidth: "none",
                  "&::-webkit-scrollbar": { display: "none" },
                }}
              >
                <Chip
                  label={`${copy.freeRobots}: ${freeBaseCount}`}
                  size="small"
                  sx={{
                    color: "#dffbff",
                    borderColor: "rgba(34,211,238,0.42)",
                    background: "rgba(34,211,238,0.1)",
                    fontWeight: 900,
                  }}
                  variant="outlined"
                />
                <Chip
                  label={`${copy.collectibleLooks}: ${collectibleCount}`}
                  size="small"
                  sx={{
                    color: "#fef3c7",
                    borderColor: "rgba(251,191,36,0.42)",
                    background: "rgba(251,191,36,0.1)",
                    fontWeight: 900,
                  }}
                  variant="outlined"
                />
              </Stack>

              <Stack
                direction="row"
                spacing={1}
                useFlexGap
                flexWrap={{ xs: "nowrap", sm: "wrap" }}
                sx={{
                  overflowX: { xs: "auto", sm: "visible" },
                  scrollbarWidth: "none",
                  "&::-webkit-scrollbar": { display: "none" },
                }}
              >
                {companionShopFilters.map((filter) => (
                  <Chip
                    key={filter}
                    label={getFilterLabel(copy.filters, filter)}
                    color={activeFilter === filter ? "primary" : "default"}
                    variant={activeFilter === filter ? "filled" : "outlined"}
                    size="small"
                    onClick={() => setActiveFilter(filter)}
                    sx={{
                      fontWeight: 900,
                      color: activeFilter === filter ? undefined : "#dffbff",
                      borderColor: "rgba(229,249,255,0.2)",
                      "&:focus-visible": {
                        outline: "2px solid #67e8f9",
                        outlineOffset: 2,
                      },
                    }}
                  />
                ))}
              </Stack>

              <Box
                data-companion-shop-mobile-collection-rail="true"
                sx={{
                  display: "grid",
                  gridTemplateColumns: {
                    xs: "repeat(2, minmax(0, 1fr))",
                    sm: "repeat(3, minmax(0, 1fr))",
                  },
                  gap: 1.1,
                  maxHeight: { xs: "min(54vh, 560px)", md: "min(64vh, 680px)" },
                  overflowY: "auto",
                  overscrollBehavior: "contain",
                  pr: { xs: 0.5, md: 0 },
                  scrollPaddingBottom: 12,
                  "&::-webkit-scrollbar": {
                    width: 8,
                  },
                  "&::-webkit-scrollbar-thumb": {
                    background: "rgba(34,211,238,0.28)",
                    borderRadius: 999,
                  },
                }}
              >
                {visibleCatalogItems.map((item) => {
                  const isOwned = hasCompanionItem(companion, item.id);
                  const isEquipped = isCompanionItemEquipped(companion, item.id);
                  const canBuy = canPurchaseCompanionItem(companion, item);
                  const isLocked = item.available && !isOwned && !canBuy;
                  const isFree = item.price === 0;
                  const isFocused = focusedPreview?.id === item.id;
                  const statusLabel = isEquipped
                    ? copy.equipped
                    : isOwned
                      ? copy.owned
                      : isLocked
                        ? copy.locked
                        : copy.available;
                  const actionLabel = isOwned || isFree ? copy.choose : copy.buyAndChoose;
                  const priceLabel = isFree ? copy.freePrice : `${item.price} ${copy.coins}`;
                  const isSaving = savingItemId === item.id;
                  const buttonDisabled = !canonical || savingItemId !== null || isEquipped || isLocked;

                  return (
                    <Paper
                      key={item.id}
                      variant="outlined"
                      tabIndex={0}
                      onMouseEnter={() => setPreviewItemId(item.id)}
                      onFocus={() => setPreviewItemId(item.id)}
                      onClick={() => setPreviewItemId(item.id)}
                      sx={{
                        p: 1,
                        minWidth: 0,
                        borderRadius: 1,
                        minHeight: { xs: 188, md: 230 },
                        cursor: "pointer",
                        borderColor: isFocused
                          ? "rgba(34,211,238,0.72)"
                          : isEquipped
                            ? "rgba(74,222,128,0.6)"
                            : "rgba(148,163,184,0.2)",
                        color: "inherit",
                        background: isFocused
                          ? "linear-gradient(150deg, rgba(8,145,178,0.28), rgba(88,28,135,0.16))"
                          : "linear-gradient(150deg, rgba(15,23,42,0.72), rgba(15,118,110,0.12))",
                        boxShadow: isFocused
                          ? "0 18px 42px rgba(34,211,238,0.16)"
                          : "none",
                        transition:
                          "transform 180ms ease, border-color 180ms ease, box-shadow 180ms ease",
                        "&:hover, &:focus-visible": {
                          transform: "translateY(-3px)",
                          borderColor: "rgba(34,211,238,0.72)",
                          outline: "none",
                        },
                      }}
                    >
                      <Stack spacing={0.9} sx={{ height: "100%" }}>
                        {item.companionKind ? (
                          <Box
                            sx={{
                              minHeight: { xs: 78, md: 102 },
                              display: "grid",
                              placeItems: "center",
                              borderRadius: 1,
                              background:
                                "linear-gradient(145deg, rgba(34,211,238,0.14), rgba(15,23,42,0.18))",
                            }}
                          >
                            <AssistantAvatar
                              name={getCatalogText(item.title, locale)}
                              variant={item.companionKind}
                              mood={isEquipped ? "celebrate" : isFocused ? "coach" : "happy"}
                              size={82}
                              active={isEquipped || isFocused}
                            />
                          </Box>
                        ) : null}
                        <Stack direction="row" spacing={0.6} useFlexGap flexWrap="wrap">
                          <Chip
                            label={getRarityLabel(copy.rarity, item.rarity)}
                            size="small"
                            color={item.rarity === "legendary" ? "secondary" : "default"}
                          />
                          <Chip
                            label={statusLabel}
                            size="small"
                            color={getStatusTone({ isEquipped, isLocked })}
                            variant={isEquipped ? "filled" : "outlined"}
                            sx={{
                              color: isEquipped ? undefined : "#dffbff",
                              borderColor: "rgba(229,249,255,0.22)",
                            }}
                          />
                        </Stack>
                        <Typography sx={{ fontWeight: 950, lineHeight: 1.15 }}>
                          {getCatalogText(item.title, locale)}
                        </Typography>
                        <Typography
                          variant="body2"
                          sx={{
                            color: "rgba(229,249,255,0.68)",
                            lineHeight: 1.35,
                            flexGrow: 1,
                          }}
                        >
                          {getCatalogText(item.tagLabel, locale)}
                        </Typography>
                        <Stack spacing={0.75}>
                          <Typography sx={{ fontWeight: 700, fontSize: 14, color: "#a7f3d0", overflowWrap: "anywhere" }}>
                            {priceLabel}
                          </Typography>
                          <Button
                            size="small"
                            variant={isEquipped ? "contained" : "outlined"}
                            disabled={buttonDisabled}
                            onClick={(event) => {
                              event.stopPropagation();
                              void handleItemAction(item);
                            }}
                            sx={{
                              width: "100%",
                              minHeight: 36,
                              minWidth: 0,
                              textTransform: "none",
                              fontWeight: 900,
                              color: isEquipped ? undefined : "#dffbff",
                              backgroundColor: isEquipped ? undefined : COLLECTION_ACTION_BACKGROUND,
                              borderColor: "rgba(229,249,255,0.24)",
                              "&:hover": {
                                backgroundColor: COLLECTION_HIGHLIGHT_COLOR,
                              },
                              "&.Mui-disabled": {
                                color: "rgba(229,249,255,0.5)",
                                borderColor: "rgba(229,249,255,0.12)",
                              },
                            }}
                          >
                            {isSaving
                              ? copy.saving
                              : isEquipped
                                ? copy.equipped
                                : actionLabel}
                          </Button>
                        </Stack>
                      </Stack>
                    </Paper>
                  );
                })}
              </Box>
            </Stack>
          </Paper>

          <Paper
            variant="outlined"
            data-companion-live-preview="true"
            sx={{
              minWidth: 0,
              width: "100%",
              position: "relative",
              minHeight: { xs: 320, sm: 430, lg: 620 },
              p: { xs: 1.25, md: 3 },
              borderRadius: 1,
              overflow: "hidden",
              borderColor: "rgba(34, 211, 238, 0.24)",
              color: "inherit",
              background:
                "linear-gradient(115deg, rgba(34,211,238,0.08) 0 1px, transparent 1px 118px), linear-gradient(145deg, rgba(2,6,23,0.88), rgba(8,47,73,0.5))",
            }}
          >
            <Box
              sx={{
                position: "absolute",
                inset: "11% 8% auto",
                height: "48%",
                border: "1px solid rgba(34,211,238,0.28)",
                borderRadius: "50%",
                transform: "rotate(-10deg)",
              }}
            />
            <Box
              sx={{
                position: "absolute",
                right: { xs: 18, md: 34 },
                bottom: 18,
                width: { xs: 120, md: 190 },
                height: 2,
                background: "linear-gradient(90deg, transparent, rgba(34,211,238,0.56), transparent)",
              }}
            />
            <Stack spacing={{ xs: 1.1, md: 2.2 }} sx={{ position: "relative", zIndex: 1, height: "100%" }}>
              <Stack spacing={0.5}>
                <Typography variant="overline" sx={{ color: "#67e8f9", fontWeight: 900 }}>
                  {copy.preview}
                </Typography>
                <Typography sx={{ color: "rgba(229,249,255,0.68)", display: { xs: "none", md: "block" } }}>
                  {copy.previewHint}
                </Typography>
              </Stack>

              <Box
                sx={{
                  position: "relative",
                  minHeight: { xs: 180, md: 320 },
                  display: "grid",
                  placeItems: "center",
                }}
              >
                {previewOrbitItems.map(({ key, x, y }, index) => {
                  const [label, description] = getToolText(locale, key);
                  const toolMeta = assistantToolIcons.find((item) => item.key === key);
                  const OrbitIcon = toolMeta?.icon ?? Sparkles;
                  const accent = toolMeta?.accent ?? "#67e8f9";

                  return (
                    <Paper
                      key={key}
                      variant="outlined"
                      data-companion-live-preview-orbit="true"
                      sx={{
                        position: "absolute",
                        left: `${x}%`,
                        top: `${y}%`,
                        transform: x > 55 ? "translateX(-50%)" : "none",
                        p: 1.1,
                        borderRadius: 1,
                        width: { xs: 128, md: 158 },
                        color: "inherit",
                        borderColor: `${accent}55`,
                        background: "rgba(15,23,42,0.72)",
                        backdropFilter: "blur(14px)",
                        display: {
                          xs: "none",
                          md: index > 5 ? "none" : "block",
                          xl: "block",
                        },
                      }}
                    >
                      <Stack direction="row" spacing={0.75} alignItems="flex-start">
                        <Box
                          sx={{
                            width: 24,
                            height: 24,
                            mt: 0.15,
                            flex: "0 0 auto",
                            display: "grid",
                            placeItems: "center",
                            borderRadius: "50%",
                            color: accent,
                            background: `${accent}1f`,
                          }}
                        >
                          <OrbitIcon size={14} />
                        </Box>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography
                            variant="caption"
                            sx={{ color: "#f8fafc", fontWeight: 950, lineHeight: 1.15 }}
                          >
                            {label}
                          </Typography>
                          <Typography
                            variant="caption"
                            sx={{
                              color: "rgba(229,249,255,0.64)",
                              display: { xs: "none", md: "block" },
                              lineHeight: 1.25,
                            }}
                          >
                            {description}
                          </Typography>
                        </Box>
                      </Stack>
                    </Paper>
                  );
                })}

                <Box
                  sx={{
                    width: { xs: 220, md: 280 },
                    aspectRatio: "1",
                    borderRadius: "50%",
                    display: "grid",
                    placeItems: "center",
                    background:
                      "linear-gradient(145deg, rgba(103,232,249,0.18), rgba(15,23,42,0.04) 58%, transparent 64%)",
                    boxShadow: "0 0 90px rgba(34,211,238,0.18)",
                  }}
                >
                  <AssistantAvatar
                    name={assistantDisplayName}
                    variant={focusedPreview?.companionKind ?? assistant.companionKind}
                    mood={focusedPreviewEquipped ? "celebrate" : "coach"}
                    size={companionRenderModePreference.value === "3d" ? 190 : 136}
                    renderMode={companionRenderModePreference.value}
                    loadingFallback={
                      <Companion3DLoadingFallback
                        label={copy.renderModeLoading}
                        size={148}
                      />
                    }
                    on3dLoadError={companionRenderModePreference.mark3dRuntimeError}
                    active
                  />
                </Box>
              </Box>

              <Paper
                variant="outlined"
                sx={{
                  p: { xs: 1.1, md: 2 },
                  mt: "auto",
                  borderRadius: 1,
                  color: "inherit",
                  borderColor: COLLECTION_HIGHLIGHT_COLOR,
                  background: "rgba(2,6,23,0.62)",
                }}
              >
                <Stack spacing={1.4}>
                  <Stack
                    direction={{ xs: "column", sm: "row" }}
                    spacing={1}
                    justifyContent="space-between"
                    alignItems={{ xs: "flex-start", sm: "center" }}
                  >
                    <Stack spacing={0.4}>
                      <Typography variant="overline" sx={{ color: "#a7f3d0", fontWeight: 900 }}>
                        {copy.currentSelection}
                      </Typography>
                      <Typography variant="h6" sx={{ fontWeight: 950, fontSize: { xs: 17, md: 20 } }}>
                        {focusedPreview
                          ? getCatalogText(focusedPreview.title, locale)
                          : copy.profileLook}
                      </Typography>
                    </Stack>
                    {focusedPreview ? (
                      <Chip
                        label={focusedPreviewStatus}
                        color={getStatusTone({
                          isEquipped: focusedPreviewEquipped,
                          isLocked: focusedPreviewLocked,
                        })}
                      />
                    ) : null}
                  </Stack>
                  <Typography
                    sx={{
                      color: "rgba(229,249,255,0.72)",
                      display: { xs: "none", md: "block" },
                    }}
                  >
                    {focusedPreview
                      ? getCatalogText(focusedPreview.description, locale)
                      : assistantDisplayName}
                  </Typography>
                  {focusedPreview ? (
                    <Stack
                      direction={{ xs: "column", sm: "row" }}
                      spacing={1}
                      alignItems={{ xs: "stretch", sm: "center" }}
                    >
                      <Button
                        variant="contained"
                        disabled={
                          !canonical ||
                          savingItemId !== null ||
                          focusedPreviewEquipped ||
                          focusedPreviewLocked
                        }
                        onClick={() => void handleItemAction(focusedPreview)}
                        sx={{ textTransform: "none", fontWeight: 950 }}
                      >
                        {savingItemId === focusedPreview.id
                          ? copy.saving
                          : focusedPreviewEquipped
                            ? copy.equipped
                            : focusedPreviewActionLabel}
                      </Button>
                      <Button
                        variant="outlined"
                        startIcon={<MessageCircle size={16} />}
                        onClick={() => navigate("/coach?section=chat")}
                        sx={{
                          textTransform: "none",
                          fontWeight: 900,
                          color: "#dffbff",
                          backgroundColor: COLLECTION_ACTION_BACKGROUND,
                          borderColor: "rgba(229,249,255,0.24)",
                          "&:hover": {
                            backgroundColor: COLLECTION_HIGHLIGHT_COLOR,
                            borderColor: "#67e8f9",
                          },
                        }}
                      >
                        {copy.tryInChat}
                      </Button>
                      <Typography sx={{ ml: { sm: "auto" }, fontWeight: 950, color: "#a7f3d0" }}>
                        {focusedPreview.price === 0
                          ? copy.freePrice
                          : `${focusedPreview.price} ${copy.coins}`}
                      </Typography>
                    </Stack>
                  ) : null}
                </Stack>
              </Paper>
            </Stack>
          </Paper>
        </Box>

        <Paper
          variant="outlined"
          data-companion-shop-capabilities="true"
          sx={{
            p: 2,
            borderRadius: 1,
            color: "inherit",
            borderColor: "rgba(34, 211, 238, 0.18)",
            background: "rgba(2,6,23,0.46)",
          }}
        >
          <Stack spacing={1.5}>
            <Stack spacing={0.4}>
              <Typography sx={{ fontWeight: 950 }}>{copy.toolBeltTitle}</Typography>
              <Typography variant="body2" sx={{ color: "rgba(229,249,255,0.7)" }}>
                {copy.toolBeltSubtitle}
              </Typography>
            </Stack>
            <Box
              data-companion-shop-tool-rail="true"
              sx={{
                display: { xs: "flex", md: "grid" },
                gridTemplateColumns: {
                  md: "repeat(3, minmax(0, 1fr))",
                  lg: "repeat(5, minmax(0, 1fr))",
                },
                gap: 1,
                overflowX: { xs: "auto", md: "visible" },
                overscrollBehaviorX: "contain",
                pb: { xs: 0.5, md: 0 },
                scrollSnapType: { xs: "x mandatory", md: "none" },
                "& > *": {
                  flex: { xs: "0 0 176px", md: "initial" },
                  scrollSnapAlign: "start",
                },
                "&::-webkit-scrollbar": {
                  height: 8,
                },
                "&::-webkit-scrollbar-thumb": {
                  background: "rgba(34,211,238,0.28)",
                  borderRadius: 999,
                },
              }}
            >
              {assistantWorkerTools.map((tool) => {
                const toolMeta =
                  assistantToolIcons.find((item) => item.key === tool.id) ??
                  assistantToolIcons[0]!;
                const ToolIcon = toolMeta.icon;
                const accent = tool.accent || toolMeta.accent;
                const [title, description] = getToolText(locale, tool.id);

                return (
                  <Box
                    key={tool.id}
                    sx={{
                      p: 1.2,
                      minHeight: 112,
                      borderRadius: 1,
                      border: "1px solid rgba(148,163,184,0.16)",
                      background:
                        "linear-gradient(150deg, rgba(15,23,42,0.72), rgba(15,118,110,0.1))",
                      transition: "transform 180ms ease, border-color 180ms ease",
                      "&:hover": {
                        transform: "translateY(-2px)",
                        borderColor: accent,
                      },
                    }}
                  >
                    <Stack spacing={0.8}>
                      <Box
                        sx={{
                          width: 34,
                          height: 34,
                          display: "grid",
                          placeItems: "center",
                          borderRadius: "50%",
                          color: accent,
                          background: `${accent}1f`,
                        }}
                      >
                        <ToolIcon size={18} />
                      </Box>
                      <Typography sx={{ fontWeight: 950, lineHeight: 1.2 }}>
                        {title}
                      </Typography>
                      <Typography
                        variant="caption"
                        sx={{ color: "rgba(229,249,255,0.62)", lineHeight: 1.35 }}
                      >
                        {description}
                      </Typography>
                    </Stack>
                  </Box>
                );
              })}
            </Box>
          </Stack>
        </Paper>
      </Stack>
    </Paper>
  );
};

export default CompanionShopCard;
