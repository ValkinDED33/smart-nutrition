import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSelector, useStore } from "react-redux";
import type { RootState } from "@app/store";
import { createRemoteProfileSaveScope } from "@shared/api/auth";
import {
  Alert,
  Box,
  Button,
  Chip,
  LinearProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  Bell,
  Check,
  Clock,
  Droplets,
  HeartPulse,
  ListChecks,
  Pause,
  Pencil,
  Play,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { useLanguage } from "@shared/language";
import { SectionCard } from "@shared/ui";
import {
  createRemoteReminder,
  deleteRemoteReminder,
  listRemoteReminders,
  updateRemoteReminderSchedule,
  updateRemoteReminderAction,
  type ReminderAction,
  type ReminderItem,
  type ReminderType,
} from "@shared/api/reminders";
import {
  formatReminderDateTime,
  formatReminderScheduleLabel,
  getReminderAdherenceRangeSummary,
  getReminderAdherenceSummary,
  getReminderPrimaryAction,
  isMedicationLikeReminderType,
  reminderTypeOptions,
  sortReminders,
  toReminderType,
  upsertReminderItem,
} from "./reminderManagementModel";
import {
  dispatchReminderUpserted,
  subscribeToReminderUpserts,
} from "./reminderEvents";

const reminderCopy = {
  uk: {
    title: "Нагадування асистента",
    subtitle:
      "Керуйте задачами й ліками, які асистент веде через сайт і Telegram. Дані зберігаються у хмарному акаунті.",
    typeLabel: "Тип",
    task: "Задача",
    medication: "Ліки",
    medicationCourse: "Курс ліків",
    pregnancySupplement: "Вагітність",
    water: "Вода",
    habit: "Звичка",
    textLabel: "Що нагадати",
    textPlaceholder: "Наприклад: Подзвонити лікарю о 10:00",
    medicationPlaceholder:
      "Наприклад: Вітамін D з обідом о 13:00, якщо є жири в їжі",
    medicationCoursePlaceholder:
      "Наприклад: Амоксиклав 875 мг, 08:00 і 20:00, 7 днів",
    pregnancySupplementPlaceholder:
      "Наприклад: Фолієва кислота за планом лікаря щодня о 09:00",
    waterPlaceholder: "Наприклад: Склянка води щодня о 09:00, 13:00 і 18:00",
    habitPlaceholder: "Наприклад: 10 хв прогулянки щодня о 19:00",
    create: "Створити",
    creating: "Створюємо...",
    refresh: "Оновити",
    empty: "Активних нагадувань поки немає.",
    loading: "Завантажуємо нагадування...",
    loadError: "Не вдалося завантажити нагадування.",
    createError:
      "Не вдалося створити нагадування. Перевірте, чи є час у тексті: о 10:00, 21:00 або щодня о 09:00.",
    actionError: "Не вдалося оновити нагадування.",
    created: "Нагадування створено.",
    updated: "Нагадування оновлено.",
    deleted: "Нагадування видалено.",
    done: "Зроблено",
    taken: "Прийнято",
    waterLogged: "Випито",
    snooze: "Через 15 хв",
    skip: "Пропустити",
    pause: "Пауза",
    resume: "Увімкнути",
    editTime: "Змінити час",
    saveTime: "Зберегти",
    cancel: "Скасувати",
    delete: "Видалити",
    confirmDelete: "Так, видалити",
    deleteConfirm: "Точно видалити?",
    timePlaceholder: "Наприклад: 22:00 або о 9 ранку",
    noSchedule: "Очікує події",
    scheduleAfterMeal: (mealType: string) => `Після прийому їжі: ${mealType}`,
    scheduleWindow: (from: string, to: string) => `вікно ${from}-${to}`,
    scheduleOffset: (minutes: number) => `через ${minutes} хв`,
    mealLabels: {
      breakfast: "сніданок",
      lunch: "обід",
      dinner: "вечеря",
      snack: "перекус",
    },
    afterMealEditText: {
      breakfast: "після сніданку",
      lunch: "після обіду",
      dinner: "після вечері",
      snack: "після перекусу",
    },
    statusActive: "Активне",
    statusPaused: "Пауза",
    oneTime: "Один раз",
    daily: "Щодня",
    next: "Наступне",
    dose: "Доза",
    portion: "Порція",
    adherence: "Історія",
    adherenceReport: "Звіт за період",
    adherence7d: "7 днів",
    adherence30d: "30 днів",
    activeReminders: (active: number, total: number) =>
      `Активних: ${active}/${total}`,
    adherenceReportEmpty: "Ще немає підтверджених дій за цей період.",
    adherenceRiskGood: "ритм стабільний",
    adherenceRiskWatch: "є пропуски",
    adherenceRiskMissing: "потрібні дані",
    completionRate: (rate: number) => `${rate}% виконано`,
    eventCounts: (completed: number, skipped: number, snoozed: number) =>
      `Прийнято/зроблено: ${completed} · пропущено: ${skipped} · перенесено: ${snoozed}`,
    noEvents: "Дій ще не було.",
    lastAction: (label: string) => `Останнє: ${label}`,
    actionLabels: {
      taken: "прийнято",
      done: "зроблено",
      skipped: "пропущено",
      snoozed: "перенесено",
    },
  },
  pl: {
    title: "Przypomnienia asystenta",
    subtitle:
      "Zarządzaj zadaniami i lekami, które asystent prowadzi przez stronę i Telegram. Dane są zapisane w chmurze konta.",
    typeLabel: "Typ",
    task: "Zadanie",
    medication: "Leki",
    medicationCourse: "Kurs leków",
    pregnancySupplement: "Ciąża",
    water: "Woda",
    habit: "Nawyk",
    textLabel: "Co przypomnieć",
    textPlaceholder: "Np. Zadzwonić do lekarza o 10:00",
    medicationPlaceholder:
      "Np. Witamina D z obiadem o 13:00, jeśli posiłek zawiera tłuszcze",
    medicationCoursePlaceholder: "Np. Amoksiklav 875 mg, 08:00 i 20:00, 7 dni",
    pregnancySupplementPlaceholder:
      "Np. Kwas foliowy według planu lekarza codziennie o 09:00",
    waterPlaceholder: "Np. Szklanka wody codziennie o 09:00, 13:00 i 18:00",
    habitPlaceholder: "Np. 10 min spaceru codziennie o 19:00",
    create: "Utwórz",
    creating: "Tworzymy...",
    refresh: "Odśwież",
    empty: "Nie ma jeszcze aktywnych przypomnień.",
    loading: "Ładujemy przypomnienia...",
    loadError: "Nie udało się załadować przypomnień.",
    createError:
      "Nie udało się utworzyć przypomnienia. Sprawdź, czy tekst zawiera czas: o 10:00, 21:00 albo codziennie o 09:00.",
    actionError: "Nie udało się zaktualizować przypomnienia.",
    created: "Przypomnienie utworzone.",
    updated: "Przypomnienie zaktualizowane.",
    deleted: "Przypomnienie usunięte.",
    done: "Zrobione",
    taken: "Przyjęte",
    waterLogged: "Wypite",
    snooze: "Za 15 min",
    skip: "Pomiń",
    pause: "Pauza",
    resume: "Wznów",
    editTime: "Zmień czas",
    saveTime: "Zapisz",
    cancel: "Anuluj",
    delete: "Usuń",
    confirmDelete: "Tak, usuń",
    deleteConfirm: "Na pewno usunąć?",
    timePlaceholder: "Np. 22:00 albo o 9 rano",
    noSchedule: "Czeka na zdarzenie",
    scheduleAfterMeal: (mealType: string) => `Po posiłku: ${mealType}`,
    scheduleWindow: (from: string, to: string) => `okno ${from}-${to}`,
    scheduleOffset: (minutes: number) => `po ${minutes} min`,
    mealLabels: {
      breakfast: "śniadanie",
      lunch: "obiad",
      dinner: "kolacja",
      snack: "przekąska",
    },
    afterMealEditText: {
      breakfast: "po śniadaniu",
      lunch: "po obiedzie",
      dinner: "po kolacji",
      snack: "po przekąsce",
    },
    statusActive: "Aktywne",
    statusPaused: "Pauza",
    oneTime: "Jednorazowo",
    daily: "Codziennie",
    next: "Następne",
    dose: "Dawka",
    portion: "Porcja",
    adherence: "Historia",
    adherenceReport: "Raport okresu",
    adherence7d: "7 dni",
    adherence30d: "30 dni",
    activeReminders: (active: number, total: number) =>
      `Aktywne: ${active}/${total}`,
    adherenceReportEmpty:
      "Nie ma jeszcze potwierdzonych działań w tym okresie.",
    adherenceRiskGood: "rytm stabilny",
    adherenceRiskWatch: "są pominięcia",
    adherenceRiskMissing: "potrzeba danych",
    completionRate: (rate: number) => `${rate}% wykonane`,
    eventCounts: (completed: number, skipped: number, snoozed: number) =>
      `Przyjęte/zrobione: ${completed} · pominięte: ${skipped} · przesunięte: ${snoozed}`,
    noEvents: "Nie ma jeszcze działań.",
    lastAction: (label: string) => `Ostatnio: ${label}`,
    actionLabels: {
      taken: "przyjęte",
      done: "zrobione",
      skipped: "pominięte",
      snoozed: "przesunięte",
    },
  },
  en: {
    title: "Assistant reminders",
    subtitle:
      "Manage tasks and medication reminders that the assistant runs through the website and Telegram. Data stays in your cloud account.",
    typeLabel: "Type",
    task: "Task",
    medication: "Medication",
    medicationCourse: "Medication course",
    pregnancySupplement: "Pregnancy supplement",
    water: "Water",
    habit: "Habit",
    textLabel: "What to remind",
    textPlaceholder: "Example: Call the doctor at 10:00",
    medicationPlaceholder:
      "Example: Vitamin D with lunch at 13:00 if the meal has fats",
    medicationCoursePlaceholder:
      "Example: Amoxiclav 875 mg, 08:00 and 20:00, 7 days",
    pregnancySupplementPlaceholder:
      "Example: Folic acid by clinician plan daily at 09:00",
    waterPlaceholder:
      "Example: A glass of water daily at 09:00, 13:00 and 18:00",
    habitPlaceholder: "Example: 10 min walk daily at 19:00",
    create: "Create",
    creating: "Creating...",
    refresh: "Refresh",
    empty: "No active reminders yet.",
    loading: "Loading reminders...",
    loadError: "Could not load reminders.",
    createError:
      "Could not create the reminder. Make sure the text includes a time: at 10:00, 21:00, or daily at 09:00.",
    actionError: "Could not update the reminder.",
    created: "Reminder created.",
    updated: "Reminder updated.",
    deleted: "Reminder deleted.",
    done: "Done",
    taken: "Taken",
    waterLogged: "Logged",
    snooze: "In 15 min",
    skip: "Skip",
    pause: "Pause",
    resume: "Resume",
    editTime: "Edit time",
    saveTime: "Save",
    cancel: "Cancel",
    delete: "Delete",
    confirmDelete: "Yes, delete",
    deleteConfirm: "Delete this reminder?",
    timePlaceholder: "Example: 22:00 or at 9 in the morning",
    noSchedule: "Waiting for event",
    scheduleAfterMeal: (mealType: string) => `After meal: ${mealType}`,
    scheduleWindow: (from: string, to: string) => `window ${from}-${to}`,
    scheduleOffset: (minutes: number) => `after ${minutes} min`,
    mealLabels: {
      breakfast: "breakfast",
      lunch: "lunch",
      dinner: "dinner",
      snack: "snack",
    },
    afterMealEditText: {
      breakfast: "after breakfast",
      lunch: "after lunch",
      dinner: "after dinner",
      snack: "after snack",
    },
    statusActive: "Active",
    statusPaused: "Paused",
    oneTime: "One time",
    daily: "Daily",
    next: "Next",
    dose: "Dose",
    portion: "Serving",
    adherence: "History",
    adherenceReport: "Period report",
    adherence7d: "7 days",
    adherence30d: "30 days",
    activeReminders: (active: number, total: number) =>
      `Active: ${active}/${total}`,
    adherenceReportEmpty: "No confirmed actions in this period yet.",
    adherenceRiskGood: "steady rhythm",
    adherenceRiskWatch: "misses found",
    adherenceRiskMissing: "needs data",
    completionRate: (rate: number) => `${rate}% completed`,
    eventCounts: (completed: number, skipped: number, snoozed: number) =>
      `Taken/done: ${completed} · skipped: ${skipped} · snoozed: ${snoozed}`,
    noEvents: "No actions yet.",
    lastAction: (label: string) => `Last: ${label}`,
    actionLabels: {
      taken: "taken",
      done: "done",
      skipped: "skipped",
      snoozed: "snoozed",
    },
  },
} as const;

const localeByLanguage = {
  uk: "uk-UA",
  pl: "pl-PL",
  en: "en-US",
} as const;

const getReminderCopy = (language: keyof typeof reminderCopy) => {
  if (language === "pl") return reminderCopy.pl;
  if (language === "en") return reminderCopy.en;

  return reminderCopy.uk;
};

const getReminderLocale = (language: keyof typeof localeByLanguage) => {
  if (language === "pl") return localeByLanguage.pl;
  if (language === "en") return localeByLanguage.en;

  return localeByLanguage.uk;
};

const getReminderTypeLabel = (
  copy: (typeof reminderCopy)[keyof typeof reminderCopy],
  reminderType: ReminderType,
) => {
  if (reminderType === "medication") return copy.medication;
  if (reminderType === "medication_course") return copy.medicationCourse;
  if (reminderType === "pregnancy_supplement") return copy.pregnancySupplement;
  if (reminderType === "water") return copy.water;
  if (reminderType === "habit") return copy.habit;

  return copy.task;
};

const getReminderPlaceholder = (
  copy: (typeof reminderCopy)[keyof typeof reminderCopy],
  reminderType: ReminderType,
) => {
  if (reminderType === "medication") return copy.medicationPlaceholder;
  if (reminderType === "medication_course")
    return copy.medicationCoursePlaceholder;
  if (reminderType === "pregnancy_supplement")
    return copy.pregnancySupplementPlaceholder;
  if (reminderType === "water") return copy.waterPlaceholder;
  if (reminderType === "habit") return copy.habitPlaceholder;

  return copy.textPlaceholder;
};

const getReminderIcon = (reminderType: ReminderType) => {
  if (reminderType === "water") {
    return <Droplets size={14} />;
  }

  if (reminderType === "pregnancy_supplement") {
    return <HeartPulse size={14} />;
  }

  if (isMedicationLikeReminderType(reminderType)) {
    return <Bell size={14} />;
  }

  return <ListChecks size={14} />;
};

const getReminderQuantityLabel = (
  copy: (typeof reminderCopy)[keyof typeof reminderCopy],
  reminderType: ReminderType,
) => {
  if (isMedicationLikeReminderType(reminderType)) {
    return copy.dose;
  }

  if (reminderType === "water") {
    return copy.portion;
  }

  return "";
};

const getReminderPrimaryActionLabel = (
  copy: (typeof reminderCopy)[keyof typeof reminderCopy],
  reminderType: ReminderType,
) => {
  if (isMedicationLikeReminderType(reminderType)) {
    return copy.taken;
  }

  if (reminderType === "water") {
    return copy.waterLogged;
  }

  return copy.done;
};

const getReminderActionLabel = (
  copy: (typeof reminderCopy)[keyof typeof reminderCopy],
  action: string,
) => {
  if (action === "taken") return copy.actionLabels.taken;
  if (action === "done") return copy.actionLabels.done;
  if (action === "skipped") return copy.actionLabels.skipped;
  if (action === "snoozed") return copy.actionLabels.snoozed;

  return action;
};

const getAdherenceRiskCopy = (
  copy: (typeof reminderCopy)[keyof typeof reminderCopy],
  riskLevel: "good" | "watch" | "missing",
) => {
  if (riskLevel === "good") return copy.adherenceRiskGood;
  if (riskLevel === "watch") return copy.adherenceRiskWatch;

  return copy.adherenceRiskMissing;
};

const getAdherenceRiskColor = (riskLevel: "good" | "watch" | "missing") => {
  if (riskLevel === "good") return "#0f766e";
  if (riskLevel === "watch") return "#b45309";

  return "#64748b";
};

const ReminderManagementCard = () => {
  const ownerId = useSelector((state: RootState) => state.auth.user?.id);
  return ownerId ? <ReminderManagementSession key={ownerId} ownerId={ownerId} /> : null;
};

const ReminderManagementSession = ({ ownerId }: { ownerId: string }) => {
  const store = useStore<RootState>();
  const { appLanguage } = useLanguage();
  const copy = getReminderCopy(appLanguage);
  const locale = getReminderLocale(appLanguage);
  const [items, setItems] = useState<ReminderItem[]>([]);
  const [type, setType] = useState<ReminderType>("task");
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [creating, setCreating] = useState(false);
  const [busyReminderIds, setBusyReminderIds] = useState<string[]>([]);
  const pendingReminderIdsRef = useRef(new Set<string>());
  const creatingRef = useRef(false);
  const lifetimeRef = useRef(0);
  const listRequestRef = useRef(0);
  const listPendingRef = useRef(false);
  const listAbortRef = useRef<AbortController | null>(null);
  const dataRevisionRef = useRef(0);
  const noticeRevisionRef = useRef(0);
  const draftRevisionRef = useRef(0);
  const confirmedChangesRef = useRef(new Map<string, {
    revision: number;
    item: ReminderItem | null;
  }>());
  const [editingReminderId, setEditingReminderId] = useState<string | null>(
    null,
  );
  const [editingText, setEditingText] = useState("");
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(
    null,
  );
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const sortedItems = useMemo(() => sortReminders(items), [items]);
  const adherenceReports = useMemo(
    () => [
      {
        label: copy.adherence7d,
        summary: getReminderAdherenceRangeSummary(sortedItems, 7),
      },
      {
        label: copy.adherence30d,
        summary: getReminderAdherenceRangeSummary(sortedItems, 30),
      },
    ],
    [copy.adherence7d, copy.adherence30d, sortedItems],
  );
  const trimmedText = text.trim();
  const canCreate = trimmedText.length >= 6 && !creating;
  const isCurrentLifetime = useCallback((lifetime: number) =>
    lifetime === lifetimeRef.current && store.getState().auth.user?.id === ownerId,
  [ownerId, store]);

  const loadReminders = useCallback(() => {
    const request = ++listRequestRef.current;
    listPendingRef.current = true;
    const lifetime = lifetimeRef.current;
    const dataRevision = dataRevisionRef.current;
    listAbortRef.current?.abort();
    const controller = new AbortController();
    listAbortRef.current = controller;
    const scope = createRemoteProfileSaveScope(ownerId, controller.signal, () => isCurrentLifetime(lifetime));

    return listRemoteReminders({ activeOnly: false, scope }).then((snapshot) => {
      if (request !== listRequestRef.current || !isCurrentLifetime(lifetime)) return;
      let reminders = snapshot;
      // Reconcile receipts that arrived after this snapshot was requested.
      for (const [id, change] of confirmedChangesRef.current) {
        if (change.revision <= dataRevision) continue;
        reminders = change.item
          ? upsertReminderItem(reminders, change.item)
          : reminders.filter((item) => item.id !== id);
      }
      confirmedChangesRef.current.clear();
      setItems(reminders);
      setLoadError(false);
    }).catch(() => {
      if (request === listRequestRef.current && isCurrentLifetime(lifetime)) {
        setLoadError(true);
      }
    }).finally(() => {
      if (request === listRequestRef.current && isCurrentLifetime(lifetime)) {
        listPendingRef.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    });
  }, [isCurrentLifetime, ownerId]);

  useEffect(() => {
    void loadReminders();
    return () => {
      listRequestRef.current += 1;
      listAbortRef.current?.abort();
    };
  }, [appLanguage, loadReminders]);

  useEffect(() => {
    let away = document.visibilityState === "hidden";
    const markAway = () => { away = true; };
    const refreshOnReturn = () => {
      if (document.visibilityState === "hidden") { away = true; return; }
      if (!away || !isCurrentLifetime(lifetimeRef.current)) return;
      away = false;
      setRefreshing(true);
      void loadReminders();
    };
    window.addEventListener("blur", markAway);
    window.addEventListener("focus", refreshOnReturn);
    document.addEventListener("visibilitychange", refreshOnReturn);
    return () => {
      window.removeEventListener("blur", markAway);
      window.removeEventListener("focus", refreshOnReturn);
      document.removeEventListener("visibilitychange", refreshOnReturn);
    };
  }, [isCurrentLifetime, loadReminders]);

  useEffect(() => () => { lifetimeRef.current += 1; }, []);

  const applyConfirmedItem = useCallback((item: ReminderItem) => {
    if (!isCurrentLifetime(lifetimeRef.current)) return;
    confirmedChangesRef.current.set(item.id, { revision: ++dataRevisionRef.current, item });
    setItems((current) => upsertReminderItem(current, item));
  }, [isCurrentLifetime]);

  useEffect(
    () => subscribeToReminderUpserts(applyConfirmedItem),
    [applyConfirmedItem],
  );

  const beginMutation = (id: string) => {
    if (!isCurrentLifetime(lifetimeRef.current) || listPendingRef.current || loadError || pendingReminderIdsRef.current.has(id)) return null;
    pendingReminderIdsRef.current.add(id);
    setBusyReminderIds([...pendingReminderIdsRef.current]);
    setNotice(null);
    return { lifetime: lifetimeRef.current, noticeRevision: ++noticeRevisionRef.current };
  };

  const finishMutation = (id: string, lifetime: number) => {
    if (!isCurrentLifetime(lifetime)) return;
    pendingReminderIdsRef.current.delete(id);
    setBusyReminderIds([...pendingReminderIdsRef.current]);
  };

  const handleCreate = async () => {
    if (!canCreate || creatingRef.current || !isCurrentLifetime(lifetimeRef.current)) {
      return;
    }

    creatingRef.current = true;
    const lifetime = lifetimeRef.current;
    const noticeRevision = ++noticeRevisionRef.current;
    const draftRevision = draftRevisionRef.current;
    setCreating(true);
    setNotice(null);

    try {
      const scope = createRemoteProfileSaveScope(ownerId, undefined, () => isCurrentLifetime(lifetime));
      const item = await createRemoteReminder({ type, text: trimmedText }, scope);
      if (!isCurrentLifetime(lifetime)) return;
      applyConfirmedItem(item);
      dispatchReminderUpserted(item);
      if (draftRevision === draftRevisionRef.current) setText("");
      if (noticeRevision === noticeRevisionRef.current) {
        setNotice({ type: "success", text: copy.created });
      }
    } catch {
      if (isCurrentLifetime(lifetime) && noticeRevision === noticeRevisionRef.current) {
        setNotice({ type: "error", text: copy.createError });
      }
    } finally {
      if (isCurrentLifetime(lifetime)) {
        creatingRef.current = false;
        setCreating(false);
      }
    }
  };

  const handleAction = async (
    reminder: ReminderItem,
    action: ReminderAction,
    options: { minutes?: number } = {},
  ) => {
    const operation = beginMutation(reminder.id);
    if (!operation) return;

    try {
      const scope = createRemoteProfileSaveScope(ownerId, undefined, () => isCurrentLifetime(operation.lifetime));
      const item = await updateRemoteReminderAction(
        reminder.id,
        action,
        options,
        scope,
      );
      if (!isCurrentLifetime(operation.lifetime)) return;
      applyConfirmedItem(item);
      dispatchReminderUpserted(item);
      if (operation.noticeRevision === noticeRevisionRef.current) {
        setNotice({ type: "success", text: copy.updated });
      }
    } catch {
      if (isCurrentLifetime(operation.lifetime) && operation.noticeRevision === noticeRevisionRef.current) {
        setNotice({ type: "error", text: copy.actionError });
      }
    } finally {
      finishMutation(reminder.id, operation.lifetime);
    }
  };

  const startEditing = (reminder: ReminderItem) => {
    noticeRevisionRef.current += 1;
    setEditingReminderId(reminder.id);
    setEditingText(
      reminder.trigger?.kind === "after_meal"
        ? copy.afterMealEditText[reminder.trigger.mealType]
        : reminder.times.join(", "),
    );
    setConfirmingDeleteId(null);
    setNotice(null);
  };

  const cancelEditing = () => {
    setEditingReminderId(null);
    setEditingText("");
  };

  const handleSaveSchedule = async (reminder: ReminderItem) => {
    const scheduleText = editingText.trim();

    if (!scheduleText) {
      setNotice({ type: "error", text: copy.actionError });
      return;
    }

    const operation = beginMutation(reminder.id);
    if (!operation) return;

    try {
      const scope = createRemoteProfileSaveScope(ownerId, undefined, () => isCurrentLifetime(operation.lifetime));
      const item = await updateRemoteReminderSchedule(
        reminder.id,
        scheduleText,
        scope,
      );
      if (!isCurrentLifetime(operation.lifetime)) return;
      applyConfirmedItem(item);
      dispatchReminderUpserted(item);
      setEditingReminderId((current) => current === reminder.id ? null : current);
      if (operation.noticeRevision === noticeRevisionRef.current) {
        setNotice({ type: "success", text: copy.updated });
      }
    } catch {
      if (isCurrentLifetime(operation.lifetime) && operation.noticeRevision === noticeRevisionRef.current) {
        setNotice({ type: "error", text: copy.actionError });
      }
    } finally {
      finishMutation(reminder.id, operation.lifetime);
    }
  };

  const handleDelete = async (reminder: ReminderItem) => {
    const operation = beginMutation(reminder.id);
    if (!operation) return;

    try {
      const scope = createRemoteProfileSaveScope(ownerId, undefined, () => isCurrentLifetime(operation.lifetime));
      await deleteRemoteReminder(reminder.id, scope);
      if (!isCurrentLifetime(operation.lifetime)) return;
      confirmedChangesRef.current.set(reminder.id, { revision: ++dataRevisionRef.current, item: null });
      setItems((current) =>
        current.filter((entry) => entry.id !== reminder.id),
      );
      if (operation.noticeRevision === noticeRevisionRef.current) {
        setNotice({ type: "success", text: copy.deleted });
      }
    } catch {
      if (isCurrentLifetime(operation.lifetime) && operation.noticeRevision === noticeRevisionRef.current) {
        setNotice({ type: "error", text: copy.actionError });
      }
    } finally {
      finishMutation(reminder.id, operation.lifetime);
      if (isCurrentLifetime(operation.lifetime)) {
        setConfirmingDeleteId((current) => current === reminder.id ? null : current);
      }
    }
  };

  return (
    <SectionCard
      title={copy.title}
      description={
        <Box
          component="span"
          data-reminder-mobile-description="true"
          sx={{ display: { xs: "none", md: "inline" } }}
        >
          {copy.subtitle}
        </Box>
      }
      tone="info"
      action={
        <Button
          variant="outlined"
          size="small"
          startIcon={<Clock size={16} />}
          onClick={() => {
            if (listPendingRef.current || !isCurrentLifetime(lifetimeRef.current)) return;
            setRefreshing(true);
            void loadReminders();
          }}
          disabled={loading || refreshing}
          sx={{ borderRadius: 999, textTransform: "none", fontWeight: 800 }}
        >
          {copy.refresh}
        </Button>
      }
    >
      <Stack spacing={{ xs: 1.15, md: 2 }}>
        {loadError && <Alert severity="error">{copy.loadError}</Alert>}
        {notice && <Alert severity={notice.type}>{notice.text}</Alert>}
        {refreshing && !loading && <LinearProgress aria-label={copy.loading} />}

        <Box
          data-reminder-mobile-create-form="true"
          component="form"
          onSubmit={(event) => {
            event.preventDefault();
            void handleCreate();
          }}
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "minmax(112px, 0.45fr) minmax(0, 1fr)",
              md: "180px minmax(0, 1fr) auto",
            },
            gap: { xs: 0.8, md: 1.2 },
            alignItems: "stretch",
          }}
        >
          <TextField
            size="small"
            select
            label={copy.typeLabel}
            value={type}
            onChange={(event) => {
              draftRevisionRef.current += 1;
              setType(toReminderType(event.target.value));
            }}
          >
            {reminderTypeOptions.map((option) => (
              <MenuItem key={option} value={option}>
                {getReminderTypeLabel(copy, option)}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            size="small"
            label={copy.textLabel}
            value={text}
            onChange={(event) => {
              draftRevisionRef.current += 1;
              setText(event.target.value);
            }}
            placeholder={getReminderPlaceholder(copy, type)}
            inputProps={{
              autoComplete: "off",
              enterKeyHint: "send",
            }}
          />
          <Button
            type="submit"
            variant="contained"
            disabled={!canCreate}
            startIcon={<Plus size={18} />}
            sx={{
              gridColumn: { xs: "1 / -1", md: "auto" },
              borderRadius: 999,
              textTransform: "none",
              fontWeight: 900,
              px: 2.4,
              background: "linear-gradient(135deg, #0f766e 0%, #65a30d 100%)",
            }}
          >
            {creating ? copy.creating : copy.create}
          </Button>
        </Box>

        {loading ? (
          <Typography color="text.secondary">{copy.loading}</Typography>
        ) : sortedItems.length === 0 ? (loadError ? null : (
          <Alert severity="info" icon={<Bell size={18} />}>
            {copy.empty}
          </Alert>
        )) : (
          <Stack spacing={1.2}>
            <Box
              data-reminder-adherence-report="true"
              sx={{
                display: { xs: "flex", md: "grid" },
                gridTemplateColumns: {
                  xs: "1fr",
                  md: "repeat(2, minmax(0, 1fr))",
                },
                gap: 1,
                overflowX: { xs: "auto", md: "visible" },
                pb: { xs: 0.3, md: 0 },
                scrollSnapType: { xs: "x mandatory", md: "none" },
                scrollbarWidth: "none",
                "& > *": {
                  flex: { xs: "0 0 264px", md: "initial" },
                  scrollSnapAlign: "start",
                },
                "&::-webkit-scrollbar": { display: "none" },
              }}
            >
              {adherenceReports.map(({ label, summary }) => {
                const color = getAdherenceRiskColor(summary.riskLevel);
                const lastActionLabel = summary.lastEvent
                  ? getReminderActionLabel(copy, summary.lastEvent.action)
                  : null;

                return (
                  <Box
                    key={label}
                    sx={{
                      p: { xs: 1.1, md: 1.35 },
                      border: "1px solid var(--sn-border-soft)",
                      borderRadius: 1,
                      bgcolor: "var(--sn-surface-elevated)",
                    }}
                  >
                    <Stack spacing={0.8}>
                      <Stack
                        direction="row"
                        spacing={1}
                        justifyContent="space-between"
                        alignItems="center"
                      >
                        <Typography sx={{ fontWeight: 900 }}>
                          {copy.adherenceReport} · {label}
                        </Typography>
                        <Chip
                          size="small"
                          label={getAdherenceRiskCopy(copy, summary.riskLevel)}
                          sx={{
                            color,
                            bgcolor:
                              summary.riskLevel === "good"
                                ? "rgba(20,184,166,0.14)"
                                : summary.riskLevel === "watch"
                                  ? "rgba(245,158,11,0.16)"
                                  : "rgba(148,163,184,0.18)",
                            fontWeight: 800,
                          }}
                        />
                      </Stack>
                      <Stack
                        direction="row"
                        spacing={1}
                        useFlexGap
                        flexWrap="wrap"
                      >
                        <Chip
                          size="small"
                          label={copy.activeReminders(
                            summary.activeReminderCount,
                            summary.reminderCount,
                          )}
                          variant="outlined"
                        />
                        <Chip
                          size="small"
                          label={
                            summary.completionRate === null
                              ? copy.adherenceReportEmpty
                              : copy.completionRate(summary.completionRate)
                          }
                          variant={
                            summary.completionRate === null
                              ? "outlined"
                              : "filled"
                          }
                        />
                      </Stack>
                      <LinearProgress
                        variant="determinate"
                        value={summary.completionRate ?? 0}
                        sx={{
                          height: 8,
                          borderRadius: 999,
                          backgroundColor: "rgba(148, 163, 184, 0.18)",
                          "& .MuiLinearProgress-bar": {
                            borderRadius: 999,
                            backgroundColor: color,
                          },
                        }}
                      />
                      <Typography variant="caption" color="text.secondary">
                        {summary.total > 0
                          ? copy.eventCounts(
                              summary.completed,
                              summary.skipped,
                              summary.snoozed,
                            )
                          : copy.adherenceReportEmpty}
                        {lastActionLabel
                          ? ` · ${copy.lastAction(lastActionLabel)}`
                          : ""}
                      </Typography>
                    </Stack>
                  </Box>
                );
              })}
            </Box>
            {sortedItems.map((reminder) => {
              const isBusy = busyReminderIds.includes(reminder.id);
              const mutationBlocked = isBusy || refreshing || loadError;
              const isEditing = editingReminderId === reminder.id;
              const isConfirmingDelete = confirmingDeleteId === reminder.id;
              const primaryAction: ReminderAction = getReminderPrimaryAction(
                reminder.type,
              );
              const primaryActionLabel = getReminderPrimaryActionLabel(
                copy,
                reminder.type,
              );
              const quantityLabel = getReminderQuantityLabel(
                copy,
                reminder.type,
              );
              const adherence = getReminderAdherenceSummary(reminder);
              const lastActionLabel = adherence.lastEvent
                ? getReminderActionLabel(copy, adherence.lastEvent.action)
                : null;
              const scheduleLabel = formatReminderScheduleLabel({
                reminder,
                mealLabels: copy.mealLabels,
                afterMealLabel: copy.scheduleAfterMeal,
                windowLabel: copy.scheduleWindow,
                offsetLabel: copy.scheduleOffset,
                noScheduleLabel: copy.noSchedule,
              });

              return (
                <Box
                  key={reminder.id}
                  sx={{
                    p: { xs: 1.15, md: 1.5 },
                    border: "1px solid var(--sn-border-soft)",
                    borderRadius: 1,
                    bgcolor: "var(--sn-surface-elevated)",
                  }}
                >
                  <Stack spacing={1.2}>
                    <Stack
                      direction={{ xs: "column", sm: "row" }}
                      spacing={1}
                      justifyContent="space-between"
                      alignItems={{ xs: "flex-start", sm: "center" }}
                    >
                      <Stack spacing={0.5} minWidth={0}>
                        <Stack
                          direction="row"
                          spacing={1}
                          alignItems="center"
                          useFlexGap
                          flexWrap={{ xs: "nowrap", sm: "wrap" }}
                          sx={{
                            overflowX: { xs: "auto", sm: "visible" },
                            scrollbarWidth: "none",
                            "&::-webkit-scrollbar": { display: "none" },
                          }}
                        >
                          <Chip
                            size="small"
                            icon={getReminderIcon(reminder.type)}
                            label={getReminderTypeLabel(copy, reminder.type)}
                          />
                          <Chip
                            size="small"
                            label={
                              reminder.repeat === "once"
                                ? copy.oneTime
                                : copy.daily
                            }
                            variant="outlined"
                          />
                          <Chip
                            size="small"
                            color={reminder.active ? "success" : "default"}
                            label={
                              reminder.active
                                ? copy.statusActive
                                : copy.statusPaused
                            }
                            variant={reminder.active ? "filled" : "outlined"}
                          />
                        </Stack>
                        <Typography
                          sx={{ fontWeight: 900, wordBreak: "break-word" }}
                        >
                          {reminder.title}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {scheduleLabel}
                          {reminder.dose && quantityLabel
                            ? ` · ${quantityLabel}: ${reminder.dose}`
                            : ""}
                        </Typography>
                        {reminder.nextRunAt && (
                          <Typography variant="body2" color="text.secondary">
                            {copy.next}:{" "}
                            {formatReminderDateTime(reminder, locale)}
                          </Typography>
                        )}
                        <Stack
                          direction="row"
                          spacing={0.8}
                          useFlexGap
                          flexWrap={{ xs: "nowrap", sm: "wrap" }}
                          sx={{
                            overflowX: { xs: "auto", sm: "visible" },
                            scrollbarWidth: "none",
                            "&::-webkit-scrollbar": { display: "none" },
                          }}
                        >
                          <Chip
                            size="small"
                            label={
                              adherence.completionRate === null
                                ? copy.noEvents
                                : copy.completionRate(adherence.completionRate)
                            }
                            color={
                              adherence.completionRate !== null &&
                              adherence.completionRate >= 80
                                ? "success"
                                : adherence.skipped > 0
                                  ? "warning"
                                  : "default"
                            }
                            variant={
                              adherence.completionRate === null
                                ? "outlined"
                                : "filled"
                            }
                          />
                          {lastActionLabel ? (
                            <Chip
                              size="small"
                              label={copy.lastAction(lastActionLabel)}
                              variant="outlined"
                            />
                          ) : null}
                        </Stack>
                        {adherence.total > 0 ? (
                          <Typography variant="caption" color="text.secondary">
                            {copy.adherence}:{" "}
                            {copy.eventCounts(
                              adherence.completed,
                              adherence.skipped,
                              adherence.snoozed,
                            )}
                          </Typography>
                        ) : null}
                      </Stack>
                    </Stack>

                    {isEditing && (
                      <Box
                        component="form"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void handleSaveSchedule(reminder);
                        }}
                        sx={{
                          display: "grid",
                          gridTemplateColumns: {
                            xs: "1fr",
                            sm: "minmax(0, 1fr) auto auto",
                          },
                          gap: 1,
                          alignItems: "center",
                        }}
                      >
                        <TextField
                          size="small"
                          label={copy.editTime}
                          value={editingText}
                          onChange={(event) =>
                            setEditingText(event.target.value)
                          }
                          placeholder={copy.timePlaceholder}
                          disabled={isBusy}
                          inputProps={{
                            autoComplete: "off",
                            inputMode: "text",
                          }}
                        />
                        <Button
                          type="submit"
                          variant="contained"
                          size="small"
                          startIcon={<Save size={16} />}
                          disabled={mutationBlocked || !editingText.trim()}
                          sx={{
                            borderRadius: 999,
                            textTransform: "none",
                            fontWeight: 800,
                          }}
                        >
                          {copy.saveTime}
                        </Button>
                        <Button
                          type="button"
                          variant="text"
                          size="small"
                          startIcon={<X size={16} />}
                          disabled={isBusy}
                          onClick={cancelEditing}
                          sx={{
                            borderRadius: 999,
                            textTransform: "none",
                            fontWeight: 800,
                          }}
                        >
                          {copy.cancel}
                        </Button>
                      </Box>
                    )}

                    <Stack
                      data-reminder-mobile-action-rail="true"
                      direction="row"
                      spacing={1}
                      useFlexGap
                      flexWrap={{ xs: "nowrap", sm: "wrap" }}
                      sx={{
                        overflowX: { xs: "auto", sm: "visible" },
                        pb: { xs: 0.3, sm: 0 },
                        scrollbarWidth: "none",
                        "& > *": { flexShrink: 0 },
                        "&::-webkit-scrollbar": { display: "none" },
                      }}
                    >
                      <Button
                        variant="contained"
                        size="small"
                        startIcon={<Check size={16} />}
                        disabled={mutationBlocked || !reminder.active}
                        onClick={() => {
                          void handleAction(reminder, primaryAction);
                        }}
                        sx={{
                          borderRadius: 999,
                          textTransform: "none",
                          fontWeight: 800,
                        }}
                      >
                        {primaryActionLabel}
                      </Button>
                      <Button
                        variant="outlined"
                        size="small"
                        startIcon={<Clock size={16} />}
                        disabled={mutationBlocked || !reminder.active}
                        onClick={() => {
                          void handleAction(reminder, "snoozed", {
                            minutes: 15,
                          });
                        }}
                        sx={{
                          borderRadius: 999,
                          textTransform: "none",
                          fontWeight: 800,
                        }}
                      >
                        {copy.snooze}
                      </Button>
                      <Button
                        variant="outlined"
                        size="small"
                        disabled={mutationBlocked || !reminder.active}
                        onClick={() => {
                          void handleAction(reminder, "skipped");
                        }}
                        sx={{
                          borderRadius: 999,
                          textTransform: "none",
                          fontWeight: 800,
                        }}
                      >
                        {copy.skip}
                      </Button>
                      <Button
                        variant="outlined"
                        size="small"
                        startIcon={
                          reminder.active ? (
                            <Pause size={16} />
                          ) : (
                            <Play size={16} />
                          )
                        }
                        disabled={mutationBlocked}
                        onClick={() => {
                          void handleAction(
                            reminder,
                            reminder.active ? "pause" : "resume",
                          );
                        }}
                        sx={{
                          borderRadius: 999,
                          textTransform: "none",
                          fontWeight: 800,
                        }}
                      >
                        {reminder.active ? copy.pause : copy.resume}
                      </Button>
                      <Button
                        variant="outlined"
                        size="small"
                        startIcon={<Pencil size={16} />}
                        disabled={isBusy}
                        onClick={() => startEditing(reminder)}
                        sx={{
                          borderRadius: 999,
                          textTransform: "none",
                          fontWeight: 800,
                        }}
                      >
                        {copy.editTime}
                      </Button>
                      <Button
                        variant={isConfirmingDelete ? "contained" : "text"}
                        color="error"
                        size="small"
                        startIcon={<Trash2 size={16} />}
                        disabled={mutationBlocked}
                        onClick={() => {
                          if (isConfirmingDelete) {
                            void handleDelete(reminder);
                            return;
                          }

                          setConfirmingDeleteId(reminder.id);
                          noticeRevisionRef.current += 1;
                          setEditingReminderId(null);
                          setNotice({
                            type: "error",
                            text: copy.deleteConfirm,
                          });
                        }}
                        sx={{
                          borderRadius: 999,
                          textTransform: "none",
                          fontWeight: 800,
                        }}
                      >
                        {isConfirmingDelete ? copy.confirmDelete : copy.delete}
                      </Button>
                      {isConfirmingDelete && (
                        <Button
                          variant="text"
                          size="small"
                          startIcon={<X size={16} />}
                          disabled={isBusy}
                          onClick={() => {
                            noticeRevisionRef.current += 1;
                            setConfirmingDeleteId(null);
                            setNotice(null);
                          }}
                          sx={{
                            borderRadius: 999,
                            textTransform: "none",
                            fontWeight: 800,
                          }}
                        >
                          {copy.cancel}
                        </Button>
                      )}
                    </Stack>
                  </Stack>
                </Box>
              );
            })}
          </Stack>
        )}
      </Stack>
    </SectionCard>
  );
};

export default ReminderManagementCard;
