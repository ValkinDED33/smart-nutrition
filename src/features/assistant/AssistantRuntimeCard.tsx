import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { ArrowUp, Info, Trash2 } from "lucide-react";
import { useDispatch, useSelector, useStore } from "react-redux";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  TextField,
  Typography,
  Tooltip,
} from "@mui/material";
import type { AppDispatch, RootState } from "../../app/store";
import { pullLatestCloudSnapshot } from "../auth/authSlice";
import {
  askAssistantRuntimeQuestion,
  buildGuidedAssistantReply,
  buildAssistantWelcomeMessage,
  clearAssistantRuntimeMemory,
  createAssistantRuntimeContext,
  getAssistantHonestyNote,
  loadAssistantConversationHistory,
  getAssistantModeLabel,
} from "@assistant/engine/assistantRuntime";
import { useLanguage } from "../../shared/language";
import { selectMealItems } from "../meal/selectors";
import { useCurrentDate } from "@shared/lib/useCurrentDate";
import { generateNutritionCoachAnalysis } from "@domain/meal/nutritionCoach";
import { buildDailyContext } from "@domain/meal/dailyContext";
import { selectDailyMacroTargets } from "../profile/selectors";
import { assistantQuickQuestionIds } from "@domain/assistant/types";
import { useAssistantChatStore } from "@features/assistant/model/store";
import type {
  AssistantConversationMessage,
  AssistantQuickQuestionId,
  AssistantRuntimeAction,
  AssistantRuntimeContext,
} from "@domain/assistant/types";
import {
  assistantSpeechBubbleVariants,
} from "@shared/ui/motion";
import type { AppLanguage } from "@shared/types/i18n";
import { trackRuntimeEvent } from "@integration/runtime/analyticsEvent";
import { resolveAssistantPromptContext } from "./assistantPromptContext";
import { getAssistantDisplayName } from "./assistantDisplayName";
import { AssistantAvatar } from "../../shared/components/AssistantAvatar";

const REMOTE_CLOUD_MODE = "remote-cloud";
const ASSISTANT_START_ALIGN = "flex-start";
const ASSISTANT_STRETCH_ALIGN = "stretch";
const EMPTY_MESSAGES: AssistantConversationMessage[] = [];

const createId = (prefix: string) =>
  globalThis.crypto?.randomUUID?.() ??
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const createWelcomeMessage = (
  context: AssistantRuntimeContext
): AssistantConversationMessage => {
  const welcome = buildAssistantWelcomeMessage(context);

  return {
    id: createId("assistant"),
    role: "assistant",
    text: welcome.text,
    mode: welcome.mode,
    followUpQuestionIds: welcome.followUpQuestionIds,
  };
};

const AssistantMessageMarkdown = ({ text }: { text: string }) => (
  <Box
    sx={{
      color: "text.primary",
      "& p": { m: 0 },
      "& p + p": { mt: 1 },
      "& ul, & ol": { m: 0, pl: 2.4 },
      "& li + li": { mt: 0.4 },
      "& table": {
        width: "100%",
        borderCollapse: "collapse",
        mt: 1,
        overflow: "hidden",
      },
      "& th, & td": {
        border: "1px solid rgba(15, 23, 42, 0.12)",
        px: 1,
        py: 0.7,
        textAlign: "left",
        verticalAlign: "top",
      },
      "& th": { bgcolor: "rgba(15, 118, 110, 0.08)", fontWeight: 800 },
      "& code": {
        px: 0.45,
        py: 0.15,
        borderRadius: 0.5,
        bgcolor: "rgba(15, 23, 42, 0.08)",
        fontFamily: "monospace",
        fontSize: "0.92em",
      },
      "& pre": {
        m: 0,
        mt: 1,
        p: 1.2,
        borderRadius: 1,
        overflowX: "auto",
        bgcolor: "rgba(15, 23, 42, 0.9)",
        color: "white",
      },
      "& pre code": {
        p: 0,
        bgcolor: "transparent",
        color: "inherit",
      },
    }}
  >
    <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
  </Box>
);

const cardCopy = {
  uk: {
    conversation: "Розмова з помічником",
    details: "Про відповідь",
    resetBody: "Видалити повідомлення цієї розмови?",
    cancel: "Скасувати",
    title: "AI-помічник на зміні",
    subtitle:
      "Один і той самий помічник читає контекст дня, дає харчовому аналізу реальні дані, пам'ятає домовленості, пояснює їжу, воду, ліки, тиск і наступну дію через backend-дані.",
    inputLabel: "Поставте швидке питання",
    inputPlaceholder: "Наприклад: що мені краще зробити далі сьогодні?",
    ask: "Запитати",
    thinking: "Думаю...",
    loadingHistory: "Підтягуємо попередній діалог...",
    historyError: "Не вдалося завантажити розмову. Повторіть завантаження перед новим повідомленням.",
    retryHistory: "Повторити",
    refreshingData: "Оновлюємо дані...",
    refreshError: "Дію підтверджено, але дані на екрані не оновилися. Оновіть дані, не повторюйте команду.",
    contextError: "Не вдалося оновити поточні дані. Оновіть їх перед новим повідомленням.",
    retryData: "Оновити дані",
    resetConversation: "Очистити розмову",
    quickTitle: "Швидкі питання",
    followUpTitle: "Що ще можна уточнити",
    quickQuestions: {
      day_status: "Як виглядає день?",
      protein_help: "Що з білком?",
      water_help: "Що з водою?",
      weight_help: "Що з вагою?",
      next_meal: "Що з'їсти зараз?",
      coach_focus: "Який зараз головний напрям?",
      motivation_focus: "Що з мотивацією?",
    } satisfies Record<AssistantQuickQuestionId, string>,
    empty: "Напишіть помічнику або оберіть швидку дію. Він працює з вашим денним контекстом, а не з випадковими шаблонами.",
    resetError: "Не вдалося підтвердити очищення розмови. Спробуйте ще раз.",
    localFallback:
      "Живий діалог тимчасово обмежений, тому я відповів за поточними даними дня.",
  },
  pl: {
    conversation: "Rozmowa z asystentem",
    details: "O odpowiedzi",
    resetBody: "Usunąć wiadomości z tej rozmowy?",
    cancel: "Anuluj",
    title: "AI asystent na zmianie",
    subtitle:
      "Ten sam asystent czyta kontekst dnia, daje kontekst dla analizy żywienia, pamięta ustalenia i prowadzi jedzenie, wodę, leki, ciśnienie oraz następny krok przez dane z backendu.",
    inputLabel: "Zadaj szybkie pytanie",
    inputPlaceholder: "Na przykład: co najlepiej zrobić dalej dzisiaj?",
    ask: "Zapytaj",
    thinking: "Myślę...",
    loadingHistory: "Wczytuję wcześniejszą rozmowę...",
    historyError: "Nie udało się wczytać rozmowy. Spróbuj ponownie przed wysłaniem nowej wiadomości.",
    retryHistory: "Ponów",
    refreshingData: "Odświeżam dane...",
    refreshError: "Działanie zostało potwierdzone, ale dane na ekranie nie zostały odświeżone. Odśwież dane, nie powtarzaj polecenia.",
    contextError: "Nie udało się odświeżyć bieżących danych. Odśwież je przed wysłaniem nowej wiadomości.",
    retryData: "Odśwież dane",
    resetConversation: "Wyczyść rozmowę",
    quickTitle: "Szybkie pytania",
    followUpTitle: "Co warto dopytać dalej",
    quickQuestions: {
      day_status: "Jak wygląda dzień?",
      protein_help: "Co z białkiem?",
      water_help: "Co z wodą?",
      weight_help: "Co z wagą?",
      next_meal: "Co zjeść teraz?",
      coach_focus: "Jaki jest teraz główny kierunek?",
      motivation_focus: "Co z motywacją?",
    } satisfies Record<AssistantQuickQuestionId, string>,
    empty: "Napisz do asystenta albo wybierz szybką akcję. On pracuje z kontekstem dnia, nie z losowymi szablonami.",
    resetError: "Nie udało się potwierdzić wyczyszczenia rozmowy. Spróbuj ponownie.",
    localFallback:
      "Żywy dialog jest chwilowo ograniczony, więc odpowiedziałem na podstawie dzisiejszych danych.",
  },
  en: {
    conversation: "Conversation with your assistant",
    details: "About this answer",
    resetBody: "Delete the messages in this conversation?",
    cancel: "Cancel",
    title: "AI assistant on duty",
    subtitle:
      "The same assistant reads today's context, remembers agreements, and works through backend data for food, water, medication, blood pressure, and next steps.",
    inputLabel: "Ask a quick question",
    inputPlaceholder: "For example: what is the best next move today?",
    ask: "Ask",
    thinking: "Thinking...",
    loadingHistory: "Loading previous conversation...",
    historyError: "Could not load the conversation. Retry loading it before sending a new message.",
    retryHistory: "Retry",
    refreshingData: "Refreshing data...",
    refreshError: "The action is confirmed, but the screen data could not refresh. Refresh data, do not repeat the command.",
    contextError: "Could not refresh your current data. Refresh it before sending a new message.",
    retryData: "Refresh data",
    resetConversation: "Clear conversation",
    quickTitle: "Quick questions",
    followUpTitle: "What else to ask",
    quickQuestions: {
      day_status: "How does today look?",
      protein_help: "What about protein?",
      water_help: "What about water?",
      weight_help: "What about weight?",
      next_meal: "What should I eat now?",
      coach_focus: "What is the coach focus?",
      motivation_focus: "What about motivation?",
    } satisfies Record<AssistantQuickQuestionId, string>,
    empty: "Message the assistant or choose a quick action. It works from your day context, not random templates.",
    resetError: "Could not confirm clearing the conversation. Try again.",
    localFallback:
      "Live conversation is temporarily limited, so I answered from today's available data.",
  },
} as const;

type CardCopy = (typeof cardCopy)[keyof typeof cardCopy];

const getCardCopy = (language: AppLanguage): CardCopy => {
  switch (language) {
    case "uk":
      return cardCopy.uk;
    case "pl":
      return cardCopy.pl;
    case "en":
    default:
      return cardCopy.en;
  }
};

const getQuickQuestionLabel = (
  copy: CardCopy,
  id: AssistantQuickQuestionId
): string => {
  switch (id) {
    case "protein_help":
      return copy.quickQuestions.protein_help;
    case "water_help":
      return copy.quickQuestions.water_help;
    case "weight_help":
      return copy.quickQuestions.weight_help;
    case "next_meal":
      return copy.quickQuestions.next_meal;
    case "coach_focus":
      return copy.quickQuestions.coach_focus;
    case "motivation_focus":
      return copy.quickQuestions.motivation_focus;
    case "day_status":
    default:
      return copy.quickQuestions.day_status;
  }
};

const getNavigationTarget = (
  actions?: AssistantRuntimeAction[]
): string | null => {
  const targetRoute =
    actions?.find(
      (action) =>
        (action.receipt?.confirmed ?? action.ok) &&
        (action.receipt?.resultType ?? action.resultType) === "navigation_handoff" &&
        typeof (action.receipt?.targetRoute ?? action.targetRoute) === "string"
    )?.receipt?.targetRoute ??
    actions?.find(
      (action) =>
        !action.receipt &&
        action.ok &&
        action.resultType === "navigation_handoff" &&
        typeof action.targetRoute === "string"
    )?.targetRoute ??
    null;

  return targetRoute?.startsWith("/") && !targetRoute.startsWith("//")
    ? targetRoute
    : null;
};

type SnapshotSlice = "water" | "meal" | "profile";

const getConfirmedSnapshotSlices = (actions: AssistantRuntimeAction[] = []): SnapshotSlice[] => {
  const slices = new Set<SnapshotSlice>();
  for (const action of actions) {
    if (!(action.receipt?.confirmed ?? action.ok)) continue;
    switch (action.receipt?.resultType ?? action.resultType) {
      case "water_added": slices.add("water"); break;
      case "meal_added":
      case "favorite_saved":
      case "recipe_created": slices.add("meal"); break;
      case "weight_logged":
      case "symptom_logged": slices.add("profile"); break;
    }
  }
  return [...slices];
};

export const AssistantRuntimeCard = () => {
  const ownerId = useSelector((state: RootState) => state.auth.user?.id);
  return ownerId ? <AssistantRuntimeSession key={ownerId} /> : null;
};

const AssistantRuntimeSession = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const reduxStore = useStore<RootState>();
  const user = useSelector((state: RootState) => state.auth.user);
  const userId = user?.id ?? null;
  const profile = useSelector((state: RootState) => state.profile);
  const water = useSelector((state: RootState) => state.water);
  const items = useSelector(selectMealItems);
  const now = useCurrentDate();
  const macroTargets = useSelector(selectDailyMacroTargets);
  const { appLanguage } = useLanguage();
  const copy = getCardCopy(appLanguage);
  const activeUserId = useAssistantChatStore((state) => state.activeUserId);
  const currentScreen = useAssistantChatStore((state) => state.currentScreen);
  const storedMessages = useAssistantChatStore((state) => state.messages);
  const storedHistoryReady = useAssistantChatStore((state) => state.historyReady);
  const setActiveUserId = useAssistantChatStore((state) => state.setActiveUserId);
  const setMessages = useAssistantChatStore((state) => state.setMessages);
  const setHistoryReady = useAssistantChatStore((state) => state.setHistoryReady);
  const resetConversationState = useAssistantChatStore(
    (state) => state.resetConversationState
  );

  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [historyLoadState, setHistoryLoadState] = useState<"loading" | "ready" | "failed">("loading");
  const [historyAttempt, setHistoryAttempt] = useState(0);
  const [dataRefreshState, setDataRefreshState] = useState<"idle" | "pending" | "failed">("pending");
  const [refreshReason, setRefreshReason] = useState<"context" | "action">("context");
  const requiredSlicesRef = useRef<SnapshotSlice[]>(["profile", "meal", "water"]);
  const dataReadInFlightRef = useRef(false);
  const [resumeVersion, setResumeVersion] = useState(0);
  const resumePendingRef = useRef(false);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(false);
  const historyReady = activeUserId === userId && storedHistoryReady && historyLoadState === "ready";
  const actionsReady = historyReady && dataRefreshState === "idle";
  const messages = activeUserId === userId && storedHistoryReady ? storedMessages : EMPTY_MESSAGES;
  const transcriptRef = useRef<HTMLDivElement>(null);
  const followLatestRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const isCurrentSession = useCallback(() =>
    mountedRef.current && reduxStore.getState().auth.user?.id === userId &&
    useAssistantChatStore.getState().activeUserId === userId,
  [reduxStore, userId]);

  const refreshData = useCallback(() => {
    if (!userId || dataReadInFlightRef.current) return Promise.resolve(false);
    dataReadInFlightRef.current = true;
    return dispatch(pullLatestCloudSnapshot({ expectedUserId: userId, preserveLocalChanges: true,
      requiredSlices: requiredSlicesRef.current })).unwrap()
      .then(() => {
        dataReadInFlightRef.current = false;
        if (!isCurrentSession()) return false;
        requiredSlicesRef.current = [];
        setDataRefreshState("idle");
        return true;
      })
      .catch(() => {
        dataReadInFlightRef.current = false;
        if (isCurrentSession()) setDataRefreshState("failed");
        return false;
      });
  }, [dispatch, isCurrentSession, userId]);

  useEffect(() => {
    const transcript = transcriptRef.current;
    if (transcript && followLatestRef.current) transcript.scrollTop = transcript.scrollHeight;
  }, [messages, historyReady, loading]);

  const coach = useMemo(
    () =>
      generateNutritionCoachAnalysis({
        items,
        dailyCalories: profile.dailyCalories,
        goal: profile.goal,
        dietStyle: profile.dietStyle,
        weight: user?.weight ?? 0,
        weightHistory: profile.weightHistory,
        waterHistory: water.history,
        now,
      }),
    [
      items,
      profile.dailyCalories,
      profile.dietStyle,
      profile.goal,
      profile.weightHistory,
      user?.weight,
      water.history,
      now,
    ]
  );

  const coachPrimaryInsight = coach.insights[0]?.code ?? "on_track";
  const dailyContext = useMemo(
    () =>
      buildDailyContext({
        items,
        dailyCalories: profile.dailyCalories,
        macroTargets,
        waterConsumedMl: water.consumedMl,
        waterLastLoggedOn: water.lastLoggedOn,
        waterTargetMl: water.dailyWaterGoal,
        waterHistory: water.history,
        now,
      }),
    [
      items,
      macroTargets,
      profile.dailyCalories,
      water.consumedMl,
      water.dailyWaterGoal,
      water.lastLoggedOn,
      water.history,
      now,
    ]
  );

  const context = useMemo<AssistantRuntimeContext>(
    () => {
      const promptContext = resolveAssistantPromptContext(currentScreen.currentPath);

      return createAssistantRuntimeContext({
        language: appLanguage,
        screen: currentScreen.screen,
        currentPath: currentScreen.currentPath,
        promptContext,
        user,
        profile,
        water,
        todayTotals: {
          caloriesConsumed: dailyContext.today.calories,
          proteinConsumed: dailyContext.today.protein,
          fatConsumed: dailyContext.today.fat,
          carbsConsumed: dailyContext.today.carbs,
        },
        todayMealEntriesCount: dailyContext.today.entries,
        macroTargets,
        coach,
        coachPrimaryInsight,
        dailyContext,
      });
    },
    [
      coach,
      coachPrimaryInsight,
      dailyContext,
      appLanguage,
      currentScreen.currentPath,
      currentScreen.screen,
      macroTargets,
      profile,
      user,
      water,
    ]
  );
  const getWelcomeMessage = useEffectEvent(() => createWelcomeMessage(context));

  useEffect(() => {
    let active = true;

    if (!userId) {
      resetConversationState();
      return () => {
        active = false;
      };
    }

    const cachedChat = useAssistantChatStore.getState();
    const hasOwnedHistory = cachedChat.activeUserId === userId && cachedChat.historyReady;
    setActiveUserId(userId);
    if (!hasOwnedHistory) {
      setHistoryReady(false);
      setMessages([]);
    }

    void loadAssistantConversationHistory(userId)
      .then((history) => {
        if (!active || !isCurrentSession()) {
          return;
        }

        setMessages(history);
        setHistoryReady(true);
        setHistoryLoadState("ready");
      })
      .catch(() => {
        if (!active || !isCurrentSession()) {
          return;
        }

        setHistoryLoadState("failed");
      });

    return () => {
      active = false;
    };
  }, [
    historyAttempt,
    isCurrentSession,
    resetConversationState,
    setActiveUserId,
    setHistoryReady,
    setMessages,
    userId,
  ]);

  useEffect(() => { void refreshData(); }, [refreshData]);

  useEffect(() => {
    if (historyReady && dataRefreshState === "idle" && messages.length === 0 && isCurrentSession()) {
      setMessages([getWelcomeMessage()]);
    }
  }, [dataRefreshState, historyReady, isCurrentSession, messages.length, setMessages]);

  useEffect(() => {
    let away = document.visibilityState === "hidden";
    const markAway = () => { away = true; };
    const refreshOnReturn = () => {
      if (document.visibilityState === "hidden") { away = true; return; }
      if (!away) return;
      away = false;
      resumePendingRef.current = true;
      setResumeVersion((version) => version + 1);
    };
    window.addEventListener("blur", markAway);
    window.addEventListener("focus", refreshOnReturn);
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => {
      window.removeEventListener("blur", markAway);
      window.removeEventListener("focus", refreshOnReturn);
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, []);

  useEffect(() => {
    if (!resumePendingRef.current || loading || dataReadInFlightRef.current || historyLoadState === "loading" ||
      document.visibilityState === "hidden" || !isCurrentSession()) return;
    resumePendingRef.current = false;
    requiredSlicesRef.current = ["profile", "meal", "water"];
    setRefreshReason("context");
    setDataRefreshState("pending");
    void refreshData();
    setHistoryLoadState("loading");
    setHistoryAttempt((attempt) => attempt + 1);
  }, [dataRefreshState, historyLoadState, isCurrentSession, loading, refreshData, resumeVersion]);

  if (!user) {
    return null;
  }

  const handleRetryData = async () => {
    if (inFlightRef.current || !isCurrentSession() || requiredSlicesRef.current.length === 0) return;
    inFlightRef.current = true;
    setDataRefreshState("pending");
    try { await refreshData(); }
    finally { inFlightRef.current = false; }
  };

  const handleAsk = async (
    nextQuestion: string,
    quickQuestionId?: AssistantQuickQuestionId
  ) => {
    const trimmedQuestion = nextQuestion.trim();

    if (!trimmedQuestion || inFlightRef.current || resumePendingRef.current || requiredSlicesRef.current.length > 0 || !historyReady || !isCurrentSession()) {
      return;
    }

    inFlightRef.current = true;
    setLoading(true);
    setError(null);
    followLatestRef.current = true;
    const userMessage: AssistantConversationMessage = {
      id: createId("user"),
      role: "user",
      text: trimmedQuestion,
    };
    const nextMessages = [...messages, userMessage];

    setMessages(nextMessages);
    setQuestion("");

    try {
      const response = await askAssistantRuntimeQuestion({
        question: trimmedQuestion,
        quickQuestionId: quickQuestionId ?? null,
        context,
      });
      if (!isCurrentSession()) return;

      const assistantMessage: AssistantConversationMessage = {
        id: createId("assistant"),
        role: "assistant",
        text: response.text,
        mode: response.mode,
        followUpQuestionIds: response.followUpQuestionIds,
        actions: response.actions,
      };
      const savedMessages = [...nextMessages, assistantMessage];
      const targetRoute = getNavigationTarget(response.actions);

      setMessages(savedMessages);

      requiredSlicesRef.current = getConfirmedSnapshotSlices(response.actions);
      if (requiredSlicesRef.current.length > 0) {
        setRefreshReason("action");
        setDataRefreshState("pending");
        if (!await refreshData()) return;
      }
      if (!isCurrentSession()) return;

      if (targetRoute) {
        trackRuntimeEvent("assistant_navigation_handoff", {
          targetRoute,
          source: "assistant-runtime-card",
        });
        navigate(targetRoute);
      }
    } catch {
      if (!isCurrentSession()) return;
      const fallback = buildGuidedAssistantReply({
        question: trimmedQuestion,
        quickQuestionId: quickQuestionId ?? null,
        context,
      });
      const assistantMessage: AssistantConversationMessage = {
        id: createId("assistant"),
        role: "assistant",
        text: fallback.text,
        mode: fallback.mode,
        followUpQuestionIds: fallback.followUpQuestionIds,
      };
      const savedMessages = [...nextMessages, assistantMessage];

      setMessages(savedMessages);
      setError(copy.localFallback);
    } finally {
      inFlightRef.current = false;
      if (isCurrentSession()) setLoading(false);
    }
  };

  const handleResetConversation = async () => {
    if (inFlightRef.current || resumePendingRef.current || requiredSlicesRef.current.length > 0 || !historyReady || !isCurrentSession()) {
      return;
    }

    inFlightRef.current = true;
    setLoading(true);
    setError(null);
    setQuestion("");

    try {
      const cleared = await clearAssistantRuntimeMemory(userId);
      if (!isCurrentSession()) return;
      if (cleared !== true) throw new Error("Conversation clear was not confirmed.");
      setMessages([createWelcomeMessage(context)]);
    } catch {
      if (isCurrentSession()) setError(copy.resetError);
    } finally {
      inFlightRef.current = false;
      if (isCurrentSession()) setLoading(false);
    }
  };

  const latestAssistantMessage = [...messages]
    .reverse()
    .find((message) => message.role === "assistant");
  const latestAssistantMode = latestAssistantMessage?.mode ?? "guided";
  const honestyNote = getAssistantHonestyNote(context, latestAssistantMode);
  const followUpQuestionIds =
    latestAssistantMessage?.followUpQuestionIds ??
    (latestAssistantMessage ? assistantQuickQuestionIds : []);
  const assistantDisplayName = getAssistantDisplayName(
    profile.assistant.name,
    appLanguage
  );

  const handleFollowUpClick = (id: AssistantQuickQuestionId) => {
    trackRuntimeEvent("assistant_followup_clicked", {
      quickQuestionId: id,
      area: context.promptContext.area,
      screenName: context.promptContext.screenName,
      path: context.currentPath,
      mode: latestAssistantMode,
    });
    void handleAsk(getQuickQuestionLabel(copy, id), id);
  };

  return (
    <Paper elevation={0} data-assistant-chat-workspace="true"
      sx={{ p: { xs: 1.5, md: 2 }, borderRadius: 1, border: "1px solid var(--sn-border-soft)", bgcolor: "var(--sn-surface-elevated)", minWidth: 0 }}>
      <Stack spacing={1.5}>
        <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
          <Box sx={{ minWidth: 0 }}>
            <Typography component="h2" sx={{ fontSize: 18, fontWeight: 800, overflowWrap: "anywhere" }}>{assistantDisplayName}</Typography>
            <Chip size="small" label={getAssistantModeLabel(context, latestAssistantMode)}
              color={latestAssistantMode === REMOTE_CLOUD_MODE ? "success" : "default"} variant="outlined" sx={{ mt: 0.5, maxWidth: "100%" }} />
          </Box>
          <Stack direction="row" spacing={0.25} sx={{ flexShrink: 0 }}>
            <Tooltip title={copy.details}>
              <IconButton aria-label={copy.details} aria-expanded={detailsOpen} aria-controls="assistant-answer-details"
                onClick={() => setDetailsOpen((open) => !open)} sx={{ width: 44, height: 44 }}><Info size={19} /></IconButton>
            </Tooltip>
            <Tooltip title={copy.resetConversation}>
              <span><IconButton aria-label={copy.resetConversation} disabled={loading || !actionsReady}
                onClick={() => setResetOpen(true)} sx={{ width: 44, height: 44 }}><Trash2 size={19} /></IconButton></span>
            </Tooltip>
          </Stack>
        </Stack>

        <Collapse in={detailsOpen}><Alert id="assistant-answer-details" severity="info">{honestyNote}</Alert></Collapse>

        <Box ref={transcriptRef} role="log" aria-label={copy.conversation} aria-live="polite" aria-relevant="additions"
          aria-busy={loading || dataRefreshState === "pending" || historyLoadState === "loading"} data-assistant-transcript="true" tabIndex={0}
          onScroll={(event) => {
            const element = event.currentTarget;
            followLatestRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
          }}
          sx={{ height: { xs: "clamp(160px, calc(100dvh - 480px), 420px)", sm: 380 },
            overflowY: "auto", overscrollBehavior: "contain", scrollbarGutter: "stable", pr: 0.5,
            overflowWrap: "anywhere", "&:focus-visible": { outline: "2px solid var(--sn-accent)", outlineOffset: 2 } }}>
          <Stack spacing={1.2}>
            {historyLoadState === "loading" ? <Typography color="text.secondary" role="status">{copy.loadingHistory}</Typography> : null}
            {messages.length === 0 && historyReady ? <Typography color="text.secondary">{copy.empty}</Typography> : null}
            <AnimatePresence initial={false}>
              {messages.map((message) => (
                <Paper key={message.id} component={motion.div} variants={assistantSpeechBubbleVariants}
                  initial="initial" animate="animate" exit="exit" variant="outlined"
                  sx={{ p: 1.25, borderRadius: 1, alignSelf: message.role === "user" ? "flex-end" : "stretch",
                    maxWidth: message.role === "user" ? "88%" : "100%", minWidth: 0,
                    borderColor: message.role === "user" ? "var(--sn-border-strong)" : "var(--sn-border-soft)",
                    bgcolor: message.role === "user" ? "var(--sn-accent-soft)" : "transparent" }}>
                  <Stack direction={message.role === "assistant" ? "row" : "column"} spacing={1}
                    alignItems={message.role === "assistant" ? ASSISTANT_START_ALIGN : ASSISTANT_STRETCH_ALIGN}
                    data-assistant-runtime-message-card={message.role}>
                    {message.role === "assistant" ? (
                      <Box data-assistant-runtime-message-avatar="true" sx={{ width: 32, height: 32, flexShrink: 0 }}>
                        <AssistantAvatar name={assistantDisplayName} variant={profile.assistant.companionKind}
                          mood={message.mode === REMOTE_CLOUD_MODE ? "happy" : "coach"} size={30}
                          active={loading && message.id === latestAssistantMessage?.id} />
                      </Box>
                    ) : null}
                    <Stack spacing={0.5} sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: "text.secondary", overflowWrap: "anywhere" }}>
                        {message.role === "user" ? user.name : assistantDisplayName}
                      </Typography>
                      {message.role === "assistant" ? <AssistantMessageMarkdown text={message.text} /> :
                        <Typography sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{message.text}</Typography>}
                    </Stack>
                  </Stack>
                </Paper>
              ))}
            </AnimatePresence>
            {loading || dataRefreshState === "pending" ? <Stack role="status" direction="row" spacing={1} alignItems="center" sx={{ py: 1 }}>
              <CircularProgress size={16} /><Typography variant="body2" color="text.secondary">{dataRefreshState === "pending" ? copy.refreshingData : copy.thinking}</Typography>
            </Stack> : null}
          </Stack>
        </Box>

        {historyLoadState === "failed" ? <Alert severity="warning" action={
          <Button color="inherit" size="small" onClick={() => {
            setHistoryLoadState("loading");
            setHistoryAttempt((attempt) => attempt + 1);
          }} sx={{ minHeight: 44 }}>{copy.retryHistory}</Button>
        }>{copy.historyError}</Alert> : null}
        {dataRefreshState === "failed" ? <Alert severity="warning" action={
          <Button color="inherit" size="small" onClick={() => { void handleRetryData(); }}
            sx={{ minHeight: 44 }}>{copy.retryData}</Button>
        }>{refreshReason === "action" ? copy.refreshError : copy.contextError}</Alert> : null}
        {error ? <Alert severity="warning">{error}</Alert> : null}

        <Stack component="form" data-assistant-composer="true" direction="row" spacing={1} alignItems="flex-end"
          onSubmit={(event) => { event.preventDefault(); void handleAsk(question); }}>
          <TextField fullWidth label={copy.inputLabel} placeholder={copy.inputPlaceholder} value={question}
            disabled={!historyReady} onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void handleAsk(question);
              }
            }}
            multiline minRows={1} maxRows={4} sx={{ minWidth: 0 }}
            />
          <Tooltip title={copy.ask}>
            <span><IconButton type="submit" aria-label={copy.ask} disabled={!question.trim() || loading || !actionsReady}
              sx={{ width: 48, height: 48, borderRadius: 1, bgcolor: "var(--sn-primary)", color: "var(--sn-on-primary)",
                "&:hover": { bgcolor: "var(--sn-primary-strong)" } }}><ArrowUp size={22} /></IconButton></span>
          </Tooltip>
        </Stack>

        <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" aria-label={copy.followUpTitle}>
          {followUpQuestionIds.slice(0, 3).map((id) => (
            <Chip key={id} clickable disabled={loading || !actionsReady} variant="outlined"
              label={getQuickQuestionLabel(copy, id)} onClick={() => handleFollowUpClick(id)}
              sx={{ minHeight: 44, maxWidth: "100%", "& .MuiChip-label": { whiteSpace: "normal", py: 0.5 } }} />
          ))}
        </Stack>
        <Box component="details" sx={{ fontSize: 14, color: "text.secondary",
          "& summary": { cursor: "pointer", minHeight: 44, display: "flex", alignItems: "center", fontWeight: 600 } }}>
          <summary>{copy.quickTitle}</summary>
          <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ pt: 0.5 }}>
            {assistantQuickQuestionIds.map((id) => <Chip key={id} clickable disabled={loading || !actionsReady}
              label={getQuickQuestionLabel(copy, id)} onClick={() => handleFollowUpClick(id)}
              sx={{ minHeight: 44, maxWidth: "100%", "& .MuiChip-label": { whiteSpace: "normal" } }} />)}
          </Stack>
        </Box>
      </Stack>

      <Dialog open={resetOpen} onClose={() => setResetOpen(false)} aria-labelledby="assistant-reset-title">
        <DialogTitle id="assistant-reset-title">{copy.resetConversation}</DialogTitle>
        <DialogContent><DialogContentText>{copy.resetBody}</DialogContentText></DialogContent>
        <DialogActions>
          <Button onClick={() => setResetOpen(false)}>{copy.cancel}</Button>
          <Button color="error" onClick={() => { setResetOpen(false); void handleResetConversation(); }}>{copy.resetConversation}</Button>
        </DialogActions>
      </Dialog>
    </Paper>
  );
};
