import crypto from "node:crypto";
import { Telegraf } from "telegraf";
import { AuthApiError, calculateMealTotalNutrients } from "../lib/domain.mjs";
import { buildAssistantWorkerToolLines } from "./assistantWorkerManifest.mjs";
import {
  buildReminderListMessage,
  createTelegramMedicationReminderRuntime,
} from "./telegramMedicationReminders.mjs";

const TELEGRAM_CONNECT_PURPOSE = "telegram_connect";
const TELEGRAM_START_RETRY_DELAY_MS = 60_000;
const TELEGRAM_CONNECT_COMPACT_PREFIX = "c2";
const TELEGRAM_CONNECT_GENERIC_PREFIX = "g2";
const TELEGRAM_CONNECT_SIGNATURE_LENGTH = 16;
const TELEGRAM_DEEP_LINK_MAX_PAYLOAD_LENGTH = 64;
const TELEGRAM_DEEP_LINK_PAYLOAD_PATTERN = /^[\w-]{1,64}$/;
const TELEGRAM_PHOTO_MAX_BYTES = 1_250_000;
const TELEGRAM_PHOTO_FETCH_TIMEOUT_MS = 15_000;
const TELEGRAM_PHOTO_MIME_BY_CONTENT_TYPE = new Map([
  ["image/jpeg", "jpeg"],
  ["image/jpg", "jpeg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);
const TELEGRAM_BOT_COMMANDS_BY_LANGUAGE = {
  uk: [
    { command: "menu", description: "Головне меню Smart Nutrition" },
    { command: "help", description: "Що вміє Smart Nutrition AI" },
    { command: "today", description: "Підсумок дня" },
    { command: "nutrition", description: "Харчування і нутрієнти" },
    { command: "water", description: "Вода сьогодні" },
    { command: "reminders", description: "Нагадування / задачі" },
    { command: "meds", description: "Активні нагадування про ліки" },
    { command: "add", description: "Додати нагадування автоматично" },
    { command: "addtask", description: "Додати задачу" },
    { command: "addmed", description: "Додати нагадування про ліки" },
    { command: "addwater", description: "Додати нагадування про воду" },
    { command: "addhabit", description: "Додати нагадування про звичку" },
    { command: "addsupplement", description: "Додати нагадування про добавку" },
    { command: "settime", description: "Змінити час нагадування" },
    { command: "profile", description: "Підключений акаунт" },
    { command: "disconnect", description: "Відключити Telegram" },
  ],
  pl: [
    { command: "menu", description: "Menu główne Smart Nutrition" },
    { command: "help", description: "Co potrafi Smart Nutrition AI" },
    { command: "today", description: "Podsumowanie dnia" },
    { command: "nutrition", description: "Jedzenie i składniki" },
    { command: "water", description: "Woda dzisiaj" },
    { command: "reminders", description: "Przypomnienia / zadania" },
    { command: "meds", description: "Aktywne przypomnienia o lekach" },
    { command: "add", description: "Dodaj przypomnienie automatycznie" },
    { command: "addtask", description: "Dodaj zadanie" },
    { command: "addmed", description: "Dodaj przypomnienie o lekach" },
    { command: "addwater", description: "Dodaj przypomnienie o wodzie" },
    { command: "addhabit", description: "Dodaj przypomnienie o nawyku" },
    { command: "addsupplement", description: "Dodaj przypomnienie o suplemencie" },
    { command: "settime", description: "Zmień czas przypomnienia" },
    { command: "profile", description: "Połączone konto" },
    { command: "disconnect", description: "Odłącz Telegram" },
  ],
  en: [
    { command: "menu", description: "Smart Nutrition main menu" },
    { command: "help", description: "What Smart Nutrition AI can do" },
    { command: "today", description: "Day summary" },
    { command: "nutrition", description: "Food and nutrients" },
    { command: "water", description: "Water today" },
    { command: "reminders", description: "Reminders / tasks" },
    { command: "meds", description: "Active medication reminders" },
    { command: "add", description: "Add reminder automatically" },
    { command: "addtask", description: "Add task" },
    { command: "addmed", description: "Add medication reminder" },
    { command: "addwater", description: "Add water reminder" },
    { command: "addhabit", description: "Add habit reminder" },
    { command: "addsupplement", description: "Add supplement reminder" },
    { command: "settime", description: "Change reminder time" },
    { command: "profile", description: "Connected account" },
    { command: "disconnect", description: "Disconnect Telegram" },
  ],
};

const TELEGRAM_LANGUAGE_FALLBACK = "uk";
const TELEGRAM_SUPPORTED_LANGUAGES = new Set(["uk", "pl", "en"]);
const TELEGRAM_COPY = {
  uk: {
    notConnected:
      "Telegram ще не підключено. Відкрийте профіль Smart Nutrition і натисніть Start за персональним посиланням.",
    alreadyConnected: (name) => `Telegram вже підключено до Smart Nutrition: ${name}.`,
    connectLinkRequired:
      "Щоб підключити Telegram, потрібне персональне посилання з профілю Smart Nutrition.",
    connectLinkPath:
      "Відкрийте Smart Nutrition → Профіль → Безпека / Акаунт і дані → Підключити Telegram.",
    plainStartDoesNotConnect:
      "Звичайний /start без персонального посилання не підключає акаунт.",
    expiredConnectLink:
      "Посилання підключення застаріло або недійсне. Створіть нове в профілі.",
    connectAccountNotFound: "Не вдалося знайти акаунт Smart Nutrition для цього посилання.",
    connectSaveFailed:
      "Не вдалося зберегти підключення Telegram. Спробуйте створити нове посилання в профілі.",
    connectedSuccess: "Telegram підключено ✅",
    profileConnected: (name) => `Підключений акаунт Smart Nutrition: ${name}`,
    chatUnknown: "Не вдалося визначити Telegram чат.",
    disconnected: "Telegram відключено від Smart Nutrition.",
    privateChatRequired: "Підключайте акаунт лише в особистому чаті з помічником.",
    disconnectFailed: "Не вдалося відключити Telegram. Спробуйте ще раз.",
    profileDataUnavailable:
      "Дані профілю тимчасово недоступні. Спробуйте трохи пізніше.",
    waterDataUnavailable: "Дані води тимчасово недоступні. Спробуйте трохи пізніше.",
    remindersDataUnavailable:
      "Нагадування тимчасово недоступні. Спробуйте трохи пізніше.",
    assistantUnavailable:
      "Асистент тимчасово недоступний. Спробуйте трохи пізніше.",
    assistantSafeFailure:
      "Я не зміг безпечно виконати цю дію. Спробуйте написати конкретніше.",
    aiUnavailableLines: [
      "Я на зв'язку як AI-помічник Smart Nutrition, але повний AI-режим зараз тимчасово недоступний.",
      "Можу виконувати підтверджені дії: вода, нагадування, день, харчування.",
    ],
    aiTemporaryUnavailable:
      "AI-помічник тимчасово недоступний. Спробуйте ще раз трохи пізніше.",
    connectTelegramInProfile: "Підключіть Telegram у профілі.",
    invalidWaterAmount: "Некоректна кількість води.",
    waterAmountClarification:
      "Не зміг визначити кількість води. Напишіть, наприклад: я випив 300 мл.",
    capabilitiesTitle: "Я можу допомагати зі Smart Nutrition:",
    commandsTitle: "Команди:",
    commandLines: [
      "/today — короткий статус дня",
      "/water — вода",
      "/nutrition — калорії та нутрієнти",
      "/meds — активні нагадування про ліки",
      "/reminders — усі активні нагадування",
      "/addmed <текст> — створити нагадування про ліки",
      "/addtask <текст> — створити звичайне нагадування",
      "/profile — статус підключення",
      "/disconnect — відключити Telegram",
    ],
    mainMenuPlaceholder: "Напишіть дію або оберіть кнопку",
    mainMenuGreeting: "Smart Nutrition поруч",
    mainMenuTitle: "Що можна зробити зараз:",
    mainMenuButtons: {
      today: "📊 День",
      reminders: "⏰ Нагадування",
      water: "💧 Вода",
      nutrition: "🧬 Харчування",
      profile: "👤 Профіль",
      help: "❔ Допомога",
    },
    todayAction: "📊 /today — швидкий підсумок дня",
    remindersAction: "⏰ /reminders — нагадування і задачі з кнопками керування",
    waterAction: "💧 /water — вода сьогодні",
    nutritionAction: "🧬 /nutrition — калорії, БЖВ і нутрієнти",
    addTaskAction: "➕ /addtask — додати задачу за часом",
    addMedicationAction: "💊 /addmed — додати нагадування про ліки",
    naturalLanguageHint:
      "Можна писати людською мовою: “нагадуй пити магній о 22:00” або “що у мене по нагадуванням”.",
    waterStatusButton: "💧 Статус води",
    retryWaterButton: "↻ Спробувати +{amount} мл ще раз",
    waterSavedAfterRetry: "Воду збережено після повтору.",
    waterSaved: "Воду збережено.",
    waterSaveFailed: "Не збереглося. Спробуйте ще раз.",
    waterStatusUpdated: "Статус оновлено.",
    waterStatusUnavailable: "Статус води тимчасово недоступний.",
    dailyTitle: "Стан на сьогодні:",
    foodEntries: (count) => `🥗 Їжа: ${count} запис(ів)`,
    calories: (current, target, percent = null) =>
      `🔥 Калорії: ${current} / ${target} ккал${percent ? ` (${percent})` : ""}`,
    protein: (value) => `🥩 Білок: ${value} г`,
    fat: (value) => `🥑 Жири: ${value} г`,
    carbs: (value) => `🍚 Вуглеводи: ${value} г`,
    sugars: (value) => `🍬 Цукри: ${value} г`,
    fiber: (value) => `🌾 Клітковина: ${value} г`,
    sodium: (value) => `🧂 Натрій: ${value} мг`,
    calcium: (value) => `🦴 Кальцій: ${value} мг`,
    iron: (value) => `🩸 Залізо: ${value} мг`,
    waterLine: (current, target, percent) => `💧 Вода: ${current} / ${target} мл (${percent})`,
    firstDailyStep:
      "Перший корисний крок — додати перший прийом їжі або випити склянку води.",
    nextDailyStep: "Я бачу день і можу підказати наступний крок по воді, білку або калоріях.",
    waterTodayTitle: "Вода сьогодні:",
    waterConsumed: (value) => `💧 Випито: ${value} мл`,
    waterTarget: (value) => `🎯 Ціль: ${value} мл`,
    progress: (percent) => `📊 Прогрес: ${percent}`,
    waterRemaining: (remaining, glasses) =>
      `Ще приблизно ${remaining} мл, це близько ${glasses} склян(ок).`,
    waterClosed: "Ціль по воді вже закрита. Красиво тримаєш ритм.",
    nutritionTitle: "Нутрієнти сьогодні:",
    photoMealMissing:
      "Надішліть фото їжі як зображення, і я підготую чернетку для перевірки.",
    photoMealUnavailable:
      "Фото-аналіз тимчасово недоступний. Спробуйте трохи пізніше.",
    photoMealFailed:
      "Не вдалося безпечно розпізнати фото. Спробуйте чіткіше фото при хорошому світлі або відкрийте фото-аналіз у застосунку.",
    photoMealDraftTitle: (dishName) =>
      `Фото їжі отримав. Я підготував чернетку: ${dishName}.`,
    photoMealDraftSubtitle: (status, confidence) =>
      `Статус: ${status}. Впевненість: ${confidence}%. Перед збереженням перевірте склад.`,
    photoMealItemsTitle: "Що бачу на фото:",
    photoMealNoItems: "Поки не бачу достатньо продуктів для чесної чернетки.",
    photoMealQuestionsTitle: "Перед збереженням уточніть:",
    photoMealCautionsTitle: "Важливо:",
    photoMealReviewRequired:
      "Я нічого не зберіг без підтвердження. Відкрийте чернетку в застосунку, перевірте порції й натисніть додати.",
    photoMealOpenAppButton: "Відкрити чернетку в Smart Nutrition",
  },
  pl: {
    notConnected:
      "Telegram nie jest jeszcze połączony. Otwórz profil Smart Nutrition i naciśnij Start w osobistym linku.",
    alreadyConnected: (name) => `Telegram jest już połączony ze Smart Nutrition: ${name}.`,
    connectLinkRequired:
      "Aby połączyć Telegram, potrzebny jest osobisty link z profilu Smart Nutrition.",
    connectLinkPath:
      "Otwórz Smart Nutrition → Profil → Bezpieczeństwo / Konto i dane → Połącz Telegram.",
    plainStartDoesNotConnect:
      "Zwykły /start bez osobistego linku nie połącza konta.",
    expiredConnectLink:
      "Link połączenia wygasł albo jest nieprawidłowy. Utwórz nowy w profilu.",
    connectAccountNotFound: "Nie udało się znaleźć konta Smart Nutrition dla tego linku.",
    connectSaveFailed:
      "Nie udało się zapisać połączenia Telegram. Spróbuj utworzyć nowy link w profilu.",
    connectedSuccess: "Telegram połączony ✅",
    profileConnected: (name) => `Połączone konto Smart Nutrition: ${name}`,
    chatUnknown: "Nie udało się rozpoznać czatu Telegram.",
    disconnected: "Telegram odłączony od Smart Nutrition.",
    privateChatRequired: "Połącz konto tylko w prywatnym czacie z asystentem.",
    disconnectFailed: "Nie udało się odłączyć Telegram. Spróbuj ponownie.",
    profileDataUnavailable:
      "Dane profilu są chwilowo niedostępne. Spróbuj trochę później.",
    waterDataUnavailable: "Dane wody są chwilowo niedostępne. Spróbuj trochę później.",
    remindersDataUnavailable:
      "Przypomnienia są chwilowo niedostępne. Spróbuj trochę później.",
    assistantUnavailable:
      "Asystent jest chwilowo niedostępny. Spróbuj trochę później.",
    assistantSafeFailure:
      "Nie mogłem bezpiecznie wykonać tej akcji. Spróbuj napisać konkretniej.",
    aiUnavailableLines: [
      "Jestem dostępny jako AI-asystent Smart Nutrition, ale pełny tryb AI jest teraz chwilowo niedostępny.",
      "Mogę wykonywać potwierdzone działania: woda, przypomnienia, dzień, jedzenie.",
    ],
    aiTemporaryUnavailable:
      "AI-asystent jest chwilowo niedostępny. Spróbuj ponownie trochę później.",
    connectTelegramInProfile: "Połącz Telegram w profilu.",
    invalidWaterAmount: "Nieprawidłowa ilość wody.",
    waterAmountClarification:
      "Nie mogłem określić ilości wody. Napisz na przykład: wypiłem 300 ml.",
    capabilitiesTitle: "Mogę pomagać w Smart Nutrition:",
    commandsTitle: "Komendy:",
    commandLines: [
      "/today — krótki status dnia",
      "/water — woda",
      "/nutrition — kalorie i składniki",
      "/meds — aktywne przypomnienia o lekach",
      "/reminders — wszystkie aktywne przypomnienia",
      "/addmed <tekst> — utwórz przypomnienie o lekach",
      "/addtask <tekst> — utwórz zwykłe przypomnienie",
      "/profile — status połączenia",
      "/disconnect — odłącz Telegram",
    ],
    mainMenuPlaceholder: "Napisz działanie albo wybierz przycisk",
    mainMenuGreeting: "Smart Nutrition jest obok",
    mainMenuTitle: "Co możesz zrobić teraz:",
    mainMenuButtons: {
      today: "📊 Dzień",
      reminders: "⏰ Przypomnienia",
      water: "💧 Woda",
      nutrition: "🧬 Odżywianie",
      profile: "👤 Profil",
      help: "❔ Pomoc",
    },
    todayAction: "📊 /today — szybkie podsumowanie dnia",
    remindersAction: "⏰ /reminders — przypomnienia i zadania z przyciskami",
    waterAction: "💧 /water — woda dzisiaj",
    nutritionAction: "🧬 /nutrition — kalorie, makro i składniki",
    addTaskAction: "➕ /addtask — dodaj zadanie z godziną",
    addMedicationAction: "💊 /addmed — dodaj przypomnienie o lekach",
    naturalLanguageHint:
      "Możesz pisać normalnym językiem: „przypomnij mi o magnezie o 22:00” albo „co z moimi przypomnieniami”.",
    waterStatusButton: "💧 Status wody",
    retryWaterButton: "↻ Spróbuj ponownie +{amount} ml",
    waterSavedAfterRetry: "Woda zapisana po ponownej próbie.",
    waterSaved: "Woda zapisana.",
    waterSaveFailed: "Nie zapisano. Spróbuj ponownie.",
    waterStatusUpdated: "Status zaktualizowany.",
    waterStatusUnavailable: "Status wody jest chwilowo niedostępny.",
    dailyTitle: "Status na dziś:",
    foodEntries: (count) => `🥗 Jedzenie: ${count} wpis(y)`,
    calories: (current, target, percent = null) =>
      `🔥 Kalorie: ${current} / ${target} kcal${percent ? ` (${percent})` : ""}`,
    protein: (value) => `🥩 Białko: ${value} g`,
    fat: (value) => `🥑 Tłuszcz: ${value} g`,
    carbs: (value) => `🍚 Węglowodany: ${value} g`,
    sugars: (value) => `🍬 Cukry: ${value} g`,
    fiber: (value) => `🌾 Błonnik: ${value} g`,
    sodium: (value) => `🧂 Sód: ${value} mg`,
    calcium: (value) => `🦴 Wapń: ${value} mg`,
    iron: (value) => `🩸 Żelazo: ${value} mg`,
    waterLine: (current, target, percent) => `💧 Woda: ${current} / ${target} ml (${percent})`,
    firstDailyStep: "Pierwszy dobry krok — dodaj pierwszy posiłek albo wypij szklankę wody.",
    nextDailyStep: "Widzę dzień i mogę podpowiedzieć następny krok dla wody, białka albo kalorii.",
    waterTodayTitle: "Woda dzisiaj:",
    waterConsumed: (value) => `💧 Wypite: ${value} ml`,
    waterTarget: (value) => `🎯 Cel: ${value} ml`,
    progress: (percent) => `📊 Postęp: ${percent}`,
    waterRemaining: (remaining, glasses) =>
      `Jeszcze około ${remaining} ml, czyli mniej więcej ${glasses} szklank(i).`,
    waterClosed: "Cel wody jest już zamknięty. Ładnie trzymasz rytm.",
    nutritionTitle: "Składniki dzisiaj:",
    photoMealMissing:
      "Wyślij zdjęcie jedzenia jako obraz, a przygotuję szkic do sprawdzenia.",
    photoMealUnavailable:
      "Analiza zdjęcia jest chwilowo niedostępna. Spróbuj trochę później.",
    photoMealFailed:
      "Nie udało się bezpiecznie rozpoznać zdjęcia. Zrób wyraźniejsze zdjęcie w dobrym świetle albo otwórz analizę zdjęcia w aplikacji.",
    photoMealDraftTitle: (dishName) =>
      `Zdjęcie jedzenia odebrane. Przygotowałem szkic: ${dishName}.`,
    photoMealDraftSubtitle: (status, confidence) =>
      `Status: ${status}. Pewność: ${confidence}%. Przed zapisem sprawdź skład.`,
    photoMealItemsTitle: "Co widzę na zdjęciu:",
    photoMealNoItems: "Nie widzę jeszcze dość produktów, żeby uczciwie przygotować szkic.",
    photoMealQuestionsTitle: "Przed zapisem sprawdź:",
    photoMealCautionsTitle: "Ważne:",
    photoMealReviewRequired:
      "Nic nie zapisałem bez potwierdzenia. Otwórz szkic w aplikacji, sprawdź porcje i naciśnij dodaj.",
    photoMealOpenAppButton: "Otwórz szkic w Smart Nutrition",
  },
  en: {
    notConnected:
      "Telegram is not connected yet. Open your Smart Nutrition profile and press Start from the personal link.",
    alreadyConnected: (name) => `Telegram is already connected to Smart Nutrition: ${name}.`,
    connectLinkRequired:
      "To connect Telegram, use the personal link from your Smart Nutrition profile.",
    connectLinkPath:
      "Open Smart Nutrition → Profile → Security / Account and data → Connect Telegram.",
    plainStartDoesNotConnect:
      "A plain /start without a personal link does not connect the account.",
    expiredConnectLink:
      "The connection link expired or is invalid. Create a new one in your profile.",
    connectAccountNotFound: "Could not find a Smart Nutrition account for this link.",
    connectSaveFailed:
      "Could not save the Telegram connection. Try creating a new link in your profile.",
    connectedSuccess: "Telegram connected ✅",
    profileConnected: (name) => `Connected Smart Nutrition account: ${name}`,
    chatUnknown: "Could not detect the Telegram chat.",
    disconnected: "Telegram disconnected from Smart Nutrition.",
    privateChatRequired: "Connect your account only in a private chat with the assistant.",
    disconnectFailed: "Could not disconnect Telegram. Try again.",
    profileDataUnavailable: "Profile data is temporarily unavailable. Try again soon.",
    waterDataUnavailable: "Water data is temporarily unavailable. Try again soon.",
    remindersDataUnavailable: "Reminders are temporarily unavailable. Try again soon.",
    assistantUnavailable: "Assistant is temporarily unavailable. Try again soon.",
    assistantSafeFailure:
      "I could not safely perform this action. Try writing it more specifically.",
    aiUnavailableLines: [
      "I am online as the Smart Nutrition AI assistant, but full AI mode is temporarily unavailable.",
      "I can still perform confirmed actions: water, reminders, day summary, and food.",
    ],
    aiTemporaryUnavailable:
      "The AI assistant is temporarily unavailable. Try again a little later.",
    connectTelegramInProfile: "Connect Telegram in your profile.",
    invalidWaterAmount: "Invalid water amount.",
    waterAmountClarification:
      "I could not detect the water amount. Write, for example: I drank 300 ml.",
    capabilitiesTitle: "I can help with Smart Nutrition:",
    commandsTitle: "Commands:",
    commandLines: [
      "/today — quick day status",
      "/water — water",
      "/nutrition — calories and nutrients",
      "/meds — active medication reminders",
      "/reminders — all active reminders",
      "/addmed <text> — create a medication reminder",
      "/addtask <text> — create a normal reminder",
      "/profile — connection status",
      "/disconnect — disconnect Telegram",
    ],
    mainMenuPlaceholder: "Type an action or choose a button",
    mainMenuGreeting: "Smart Nutrition is nearby",
    mainMenuTitle: "What you can do now:",
    mainMenuButtons: {
      today: "📊 Day",
      reminders: "⏰ Reminders",
      water: "💧 Water",
      nutrition: "🧬 Nutrition",
      profile: "👤 Profile",
      help: "❔ Help",
    },
    todayAction: "📊 /today — quick day summary",
    remindersAction: "⏰ /reminders — reminders and tasks with action buttons",
    waterAction: "💧 /water — water today",
    nutritionAction: "🧬 /nutrition — calories, macros, and nutrients",
    addTaskAction: "➕ /addtask — add a timed task",
    addMedicationAction: "💊 /addmed — add a medication reminder",
    naturalLanguageHint:
      "You can write naturally: “remind me to take magnesium at 22:00” or “what reminders do I have”.",
    waterStatusButton: "💧 Water status",
    retryWaterButton: "↻ Try +{amount} ml again",
    waterSavedAfterRetry: "Water saved after retry.",
    waterSaved: "Water saved.",
    waterSaveFailed: "Could not save. Try again.",
    waterStatusUpdated: "Status updated.",
    waterStatusUnavailable: "Water status is temporarily unavailable.",
    dailyTitle: "Today status:",
    foodEntries: (count) => `🥗 Food: ${count} entr${count === 1 ? "y" : "ies"}`,
    calories: (current, target, percent = null) =>
      `🔥 Calories: ${current} / ${target} kcal${percent ? ` (${percent})` : ""}`,
    protein: (value) => `🥩 Protein: ${value} g`,
    fat: (value) => `🥑 Fat: ${value} g`,
    carbs: (value) => `🍚 Carbs: ${value} g`,
    sugars: (value) => `🍬 Sugars: ${value} g`,
    fiber: (value) => `🌾 Fiber: ${value} g`,
    sodium: (value) => `🧂 Sodium: ${value} mg`,
    calcium: (value) => `🦴 Calcium: ${value} mg`,
    iron: (value) => `🩸 Iron: ${value} mg`,
    waterLine: (current, target, percent) => `💧 Water: ${current} / ${target} ml (${percent})`,
    firstDailyStep: "First useful step: add your first meal or drink a glass of water.",
    nextDailyStep: "I can see the day and suggest the next step for water, protein, or calories.",
    waterTodayTitle: "Water today:",
    waterConsumed: (value) => `💧 Drank: ${value} ml`,
    waterTarget: (value) => `🎯 Goal: ${value} ml`,
    progress: (percent) => `📊 Progress: ${percent}`,
    waterRemaining: (remaining, glasses) =>
      `About ${remaining} ml left, roughly ${glasses} glass(es).`,
    waterClosed: "Water goal is already closed. Nice rhythm.",
    nutritionTitle: "Nutrition today:",
    photoMealMissing:
      "Send the food photo as an image, and I will prepare a review draft.",
    photoMealUnavailable:
      "Photo analysis is temporarily unavailable. Try again a little later.",
    photoMealFailed:
      "I could not safely recognize this photo. Try a clearer, well-lit photo or open photo analysis in the app.",
    photoMealDraftTitle: (dishName) =>
      `Food photo received. I prepared a draft: ${dishName}.`,
    photoMealDraftSubtitle: (status, confidence) =>
      `Status: ${status}. Confidence: ${confidence}%. Review ingredients before saving.`,
    photoMealItemsTitle: "What I can see:",
    photoMealNoItems: "I do not see enough food to make an honest draft yet.",
    photoMealQuestionsTitle: "Before saving, check:",
    photoMealCautionsTitle: "Important:",
    photoMealReviewRequired:
      "I did not save anything without confirmation. Open the draft in the app, check portions, and press add.",
    photoMealOpenAppButton: "Open draft in Smart Nutrition",
  },
};

const normalizeTelegramLanguage = (value) => {
  const language = String(value ?? "").trim().toLowerCase();
  return TELEGRAM_SUPPORTED_LANGUAGES.has(language) ? language : TELEGRAM_LANGUAGE_FALLBACK;
};

const getTelegramCopy = (language) =>
  TELEGRAM_COPY[normalizeTelegramLanguage(language)] ?? TELEGRAM_COPY[TELEGRAM_LANGUAGE_FALLBACK];

const TELEGRAM_PHOTO_INTAKE_COPY = {
  uk: {
    photoUnavailable:
      "Фото-аналіз тимчасово недоступний. Спробуйте трохи пізніше.",
    photoFailed:
      "Не вдалося безпечно прочитати фото. Спробуйте чіткіше фото при хорошому світлі або додайте короткий підпис.",
    received: "Фото отримав.",
    status: (kind, confidence) => `Тип: ${kind}. Впевненість: ${confidence}%.`,
    bloodPressureTitle: "Показники тиску",
    systolic: "Систолічний",
    diastolic: "Діастолічний",
    pulse: "Пульс",
    measuredAt: "Час на фото",
    medicationsTitle: "Що бачу по ліках",
    visibleTextTitle: "Видимий текст",
    questionsTitle: "Потрібно підтвердити",
    cautionsTitle: "Важливо",
    saveBloodPressureButton: "Зберегти тиск",
    bloodPressureSaved: "Тиск збережено в профілі.",
    bloodPressureSaveFailed: "Не вдалося підтвердити збереження тиску.",
    bloodPressureInvalid: "Не бачу повних показників тиску для збереження.",
    notSaved:
      "Я нічого не зберіг без підтвердження. Для тиску, ліків і рецептів я готую чернетку, а збереження має пройти через підтверджений контракт Smart Nutrition.",
    foodReview: "Їжу передаю в звичайний фото-аналіз страв.",
  },
  pl: {
    photoUnavailable:
      "Analiza zdjęcia jest chwilowo niedostępna. Spróbuj trochę później.",
    photoFailed:
      "Nie udało się bezpiecznie odczytać zdjęcia. Spróbuj zrobić wyraźniejsze zdjęcie w dobrym świetle albo dodaj krótki opis.",
    received: "Zdjęcie odebrane.",
    status: (kind, confidence) => `Typ: ${kind}. Pewność: ${confidence}%.`,
    bloodPressureTitle: "Pomiar ciśnienia",
    systolic: "Skurczowe",
    diastolic: "Rozkurczowe",
    pulse: "Puls",
    measuredAt: "Czas na zdjęciu",
    medicationsTitle: "Co widzę przy lekach",
    visibleTextTitle: "Widoczny tekst",
    questionsTitle: "Do potwierdzenia",
    cautionsTitle: "Ważne",
    saveBloodPressureButton: "Zapisz ciśnienie",
    bloodPressureSaved: "Ciśnienie zapisane w profilu.",
    bloodPressureSaveFailed: "Nie udało się potwierdzić zapisu ciśnienia.",
    bloodPressureInvalid: "Nie widzę pełnego pomiaru ciśnienia do zapisu.",
    notSaved:
      "Nic nie zapisałem bez potwierdzenia. Ciśnienie, leki i recepty są najpierw szkicem, a zapis musi przejść przez potwierdzony kontrakt Smart Nutrition.",
    foodReview: "Jedzenie przekazuję do zwykłej analizy zdjęcia posiłku.",
  },
  en: {
    photoUnavailable:
      "Photo analysis is temporarily unavailable. Please try again a little later.",
    photoFailed:
      "I could not safely read this photo. Try a clearer photo in good light or add a short caption.",
    received: "Photo received.",
    status: (kind, confidence) => `Type: ${kind}. Confidence: ${confidence}%.`,
    bloodPressureTitle: "Blood pressure reading",
    systolic: "Systolic",
    diastolic: "Diastolic",
    pulse: "Pulse",
    measuredAt: "Visible time",
    medicationsTitle: "What I can read about medication",
    visibleTextTitle: "Visible text",
    questionsTitle: "Please confirm",
    cautionsTitle: "Important",
    saveBloodPressureButton: "Save blood pressure",
    bloodPressureSaved: "Blood pressure saved to your profile.",
    bloodPressureSaveFailed: "Could not confirm the blood pressure save.",
    bloodPressureInvalid: "I do not see a complete blood pressure reading to save.",
    notSaved:
      "I did not save anything without confirmation. Blood pressure, medication, and prescription photos stay as drafts until Smart Nutrition confirms the save through its backend contract.",
    foodReview: "Food photos are passed to the normal meal photo analyzer.",
  },
};

const getTelegramPhotoIntakeCopy = (language) =>
  TELEGRAM_PHOTO_INTAKE_COPY[normalizeTelegramLanguage(language)] ??
  TELEGRAM_PHOTO_INTAKE_COPY[TELEGRAM_LANGUAGE_FALLBACK];

const getTelegramLanguageFromSnapshot = (snapshot = {}) =>
  normalizeTelegramLanguage(snapshot?.profile?.languagePreference);

const getTelegramLanguageFromCode = (value) => {
  const code = String(value ?? "").trim().toLowerCase();

  if (code.startsWith("pl")) {
    return "pl";
  }

  if (code.startsWith("en")) {
    return "en";
  }

  if (code.startsWith("uk") || code.startsWith("ua")) {
    return "uk";
  }

  return TELEGRAM_LANGUAGE_FALLBACK;
};

const buildTelegramMainMenuKeyboard = (language = TELEGRAM_LANGUAGE_FALLBACK) => {
  const copy = getTelegramCopy(language);
  const buttons = copy.mainMenuButtons;

  return {
    reply_markup: {
      keyboard: [
        [{ text: buttons.today }, { text: buttons.reminders }],
        [{ text: buttons.water }, { text: buttons.nutrition }],
        [{ text: buttons.profile }, { text: buttons.help }],
      ],
      resize_keyboard: true,
      one_time_keyboard: false,
      input_field_placeholder: copy.mainMenuPlaceholder,
    },
  };
};

const normalizeTelegramButtonText = (value) =>
  String(value ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}/]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const getTelegramMainMenuCommandFromText = (value) => {
  const normalized = normalizeTelegramButtonText(value);

  if (!normalized) {
    return null;
  }

  const commands = {
    "/today": "today",
    "/water": "water",
    "/nutrition": "nutrition",
    "/profile": "profile",
    "/help": "help",
    "/menu": "menu",
  };

  if (commands[normalized]) {
    return commands[normalized];
  }

  for (const copy of Object.values(TELEGRAM_COPY)) {
    for (const [command, label] of Object.entries(copy.mainMenuButtons)) {
      if (normalizeTelegramButtonText(label) === normalized) {
        return command;
      }
    }
  }

  if (/^(меню|menu|главное меню|головне меню)$/iu.test(value)) {
    return "menu";
  }

  return null;
};

const TELEGRAM_WATER_QUICK_AMOUNTS_ML = [250, 500];

const buildTelegramWaterActionKeyboard = ({
  retryAmountMl = null,
  language = TELEGRAM_LANGUAGE_FALLBACK,
} = {}) => {
  const copy = getTelegramCopy(language);
  const volumeUnit = normalizeTelegramLanguage(language) === "uk" ? "мл" : "ml";

  return {
    reply_markup: {
      inline_keyboard: [
        [
          ...TELEGRAM_WATER_QUICK_AMOUNTS_ML.map((amountMl) => ({
            text: `+${amountMl} ${volumeUnit}`,
            callback_data: `water:add:${amountMl}`,
          })),
        ],
        [{ text: copy.waterStatusButton, callback_data: "water:status" }],
        ...(retryAmountMl
          ? [
              [
                {
                  text: copy.retryWaterButton.replace("{amount}", String(retryAmountMl)),
                  callback_data: `water:retry:${retryAmountMl}`,
                },
              ],
            ]
          : []),
      ],
    },
  };
};

const toTrimmedString = (value, fallback = "") =>
  typeof value === "string" ? value.trim() : fallback;

const toSafeErrorCode = (error) =>
  String(error?.code ?? error?.name ?? "TELEGRAM_ERROR")
    .replace(/[^\w.-]+/g, "_")
    .slice(0, 80);

const toSafeErrorMessage = (error) =>
  String(error?.message ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);

const base64UrlEncodeJson = (value) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

const base64UrlEncodeString = (value) =>
  Buffer.from(String(value)).toString("base64url");

const base64UrlDecodeString = (value) =>
  Buffer.from(String(value), "base64url").toString("utf8");

const signPayload = (encodedPayload, secret) =>
  crypto.createHmac("sha256", secret).update(encodedPayload).digest("base64url");

const signCompactPayload = (payload, secret) =>
  crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("hex")
    .slice(0, TELEGRAM_CONNECT_SIGNATURE_LENGTH);

const timingSafeEqualString = (left, right) => {
  const leftBuffer = Buffer.from(String(left ?? ""));
  const rightBuffer = Buffer.from(String(right ?? ""));

  return (
    leftBuffer.length === rightBuffer.length &&
    crypto.timingSafeEqual(leftBuffer, rightBuffer)
  );
};

const normalizeBotUsername = (value) =>
  toTrimmedString(value, "SmartNutritionBot").replace(/^@+/, "") || "SmartNutritionBot";

const maskTelegramPayload = (value) => {
  const payload = toTrimmedString(value);

  if (!payload) {
    return { length: 0, preview: "" };
  }

  return {
    length: payload.length,
    preview:
      payload.length <= 18
        ? payload
        : `${payload.slice(0, 8)}...${payload.slice(-6)}`,
  };
};

const maskTelegramChatId = (value) => {
  const chatId = toTrimmedString(value === null || value === undefined ? "" : String(value));

  if (!chatId) {
    return { present: false };
  }

  return {
    present: true,
    length: chatId.length,
    suffix: chatId.slice(-4),
  };
};

const getTelegramChatIdFromContext = (ctx) => {
  const chatId =
    ctx?.chat?.id ??
    ctx?.callbackQuery?.message?.chat?.id ??
    ctx?.update?.callback_query?.message?.chat?.id ??
    ctx?.message?.chat?.id ??
    ctx?.update?.message?.chat?.id ??
    null;

  return chatId === null || chatId === undefined ? null : String(chatId);
};

const getTelegramLanguageFromContext = (ctx) =>
  getTelegramLanguageFromCode(
    ctx?.from?.language_code ??
      ctx?.message?.from?.language_code ??
      ctx?.callbackQuery?.from?.language_code ??
      ctx?.update?.callback_query?.from?.language_code ??
      ctx?.update?.message?.from?.language_code
  );

const toCompactUserId = (userId) => {
  const match = /^user-([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})$/i.exec(
    String(userId ?? "")
  );

  return match ? match.slice(1).join("").toLowerCase() : null;
};

const fromCompactUserId = (value) => {
  const normalized = String(value ?? "").toLowerCase();

  if (!/^[0-9a-f]{32}$/.test(normalized)) {
    return null;
  }

  return `user-${normalized.slice(0, 8)}-${normalized.slice(8, 12)}-${normalized.slice(
    12,
    16
  )}-${normalized.slice(16, 20)}-${normalized.slice(20)}`;
};

const toBase36ExpiresAt = (value) =>
  Math.floor(Number(value) / 1000).toString(36);

const fromBase36ExpiresAt = (value) => {
  const seconds = Number.parseInt(String(value ?? ""), 36);

  return Number.isFinite(seconds) ? seconds * 1000 : NaN;
};

const createTelegramSafeConnectToken = ({ userId, secret, expiresAt }) => {
  const compactUserId = toCompactUserId(userId);
  const expiresAtBase36 = toBase36ExpiresAt(expiresAt);
  const nonce = crypto.randomBytes(6).toString("hex");

  if (compactUserId) {
    const encodedUserId = Buffer.from(compactUserId, "hex").toString("base64url");
    const payload = `${encodedUserId}_${nonce}_${expiresAtBase36}`;
    const signature = signCompactPayload(
      `${TELEGRAM_CONNECT_COMPACT_PREFIX}_${payload}`,
      secret
    );
    return `${TELEGRAM_CONNECT_COMPACT_PREFIX}_${payload}_${signature}`;
  }

  const encodedUserId = base64UrlEncodeString(userId);
  const payload = `${encodedUserId}_${nonce}_${expiresAtBase36}`;
  const signature = signCompactPayload(
    `${TELEGRAM_CONNECT_GENERIC_PREFIX}_${payload}`,
    secret
  );
  const token = `${TELEGRAM_CONNECT_GENERIC_PREFIX}_${payload}_${signature}`;

  return TELEGRAM_DEEP_LINK_PAYLOAD_PATTERN.test(token) ? token : null;
};

const extractTelegramStartPayload = (ctx) => {
  const candidates = [
    ["payload", ctx?.payload],
    ["startPayload", ctx?.startPayload],
  ];

  for (const [source, value] of candidates) {
    const payload = toTrimmedString(value);

    if (payload) {
      return { payload, source };
    }
  }

  const text = toTrimmedString(ctx?.message?.text ?? ctx?.update?.message?.text);
  const match = /^\/start(?:@\w+)?(?:\s+(.+))?$/i.exec(text);
  const payload = toTrimmedString(match?.[1]);

  return payload ? { payload, source: "message.text" } : { payload: "", source: "none" };
};

const verifyCompactTelegramConnectToken = ({ token, secret, now }) => {
  const parts = String(token ?? "").split("_");

  if (parts.length < 4) {
    return {
      ok: false,
      reason: "invalid_compact_shape",
    };
  }

  const prefix = parts[0];
  const signature = parts.at(-1);
  const expiresAtBase36 = parts.at(-2);
  const singleUseFormat = prefix === "c2" || prefix === "g2";
  const encodedUserId = parts.slice(1, singleUseFormat ? -3 : -2).join("_");
  const expectedSignature = signCompactPayload(
    parts.slice(0, -1).join("_"),
    secret
  );

  if (!timingSafeEqualString(signature, expectedSignature)) {
    return {
      ok: false,
      reason: "signature_mismatch",
      decoded: { prefix },
    };
  }

  const expiresAt = fromBase36ExpiresAt(expiresAtBase36);

  if (!Number.isFinite(expiresAt) || expiresAt <= now) {
    return {
      ok: false,
      reason: "expired",
      decoded: { prefix, expiresAt: Number.isFinite(expiresAt) ? expiresAt : null },
    };
  }

  const userId =
    prefix === TELEGRAM_CONNECT_COMPACT_PREFIX
      ? fromCompactUserId(Buffer.from(encodedUserId, "base64url").toString("hex"))
      : prefix === "c1"
        ? fromCompactUserId(encodedUserId)
        : base64UrlDecodeString(encodedUserId);

  if (!userId) {
    return {
      ok: false,
      reason: "invalid_user_id",
      decoded: { prefix, expiresAt },
    };
  }

  return {
    ok: true,
    userId,
    expiresAt,
    decoded: {
      prefix,
      userId,
      expiresAt,
      purpose: TELEGRAM_CONNECT_PURPOSE,
    },
  };
};

const formatNumber = (value, digits = 0) => {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue.toFixed(digits) : "0";
};

const formatPercent = (current, target) => {
  const currentNumber = Number(current) || 0;
  const targetNumber = Number(target) || 0;

  if (targetNumber <= 0) {
    return "0%";
  }

  return `${Math.min(Math.round((currentNumber / targetNumber) * 100), 999)}%`;
};

const getDateKey = (value = new Date()) => {
  const date = value instanceof Date ? value : new Date(value);

  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
};

const getTodayMealEntries = (mealState = {}, now = new Date()) => {
  const todayKey = getDateKey(now);
  const items = Array.isArray(mealState.items) ? mealState.items : [];

  return items.filter((item) => getDateKey(item?.eatenAt ?? 0) === todayKey);
};

const getLatestWeight = (profile = {}, user = {}) => {
  const history = Array.isArray(profile.weightHistory) ? profile.weightHistory : [];
  const latest = Number(history.at(-1)?.weight ?? user.weight ?? 0);

  return Number.isFinite(latest) ? latest : 0;
};

const getFirstWeight = (profile = {}, latestWeight = 0) => {
  const history = Array.isArray(profile.weightHistory) ? profile.weightHistory : [];
  const first = Number(history[0]?.weight ?? latestWeight);

  return Number.isFinite(first) ? first : latestWeight;
};

const hasWomenHealthContext = (womenHealth = {}) => {
  if (!womenHealth || typeof womenHealth !== "object" || Array.isArray(womenHealth)) {
    return false;
  }

  return (
    (typeof womenHealth.mode === "string" && womenHealth.mode !== "none") ||
    Number.isFinite(Number(womenHealth.pregnancyWeek)) ||
    Boolean(womenHealth.dueDate) ||
    Boolean(womenHealth.lastPeriodStartDate) ||
    (typeof womenHealth.notes === "string" && womenHealth.notes.trim().length > 0) ||
    (Array.isArray(womenHealth.symptomHistory) && womenHealth.symptomHistory.length > 0)
  );
};

const buildTelegramAssistantContextFromSnapshot = ({ user, snapshot }) => {
  const profile = snapshot?.profile ?? {};
  const womenHealth = profile.womenHealth;
  const water = snapshot?.water ?? {};
  const todayEntries = getTodayMealEntries(snapshot?.meal ?? {});
  const nutrients = calculateMealTotalNutrients(todayEntries);
  const latestWeight = getLatestWeight(profile, user);
  const firstWeight = getFirstWeight(profile, latestWeight);
  const dailyCalories = Number(profile.dailyCalories) || 0;
  const waterConsumedMl = Number(water.consumedMl) || 0;
  const waterTargetMl = Number(water.dailyWaterGoal) || 0;
  const motivation = profile.motivation ?? {};

  return {
    interactionChannel: "telegram",
    onboarding: profile.assistant?.onboarding,
    assistantName: profile.assistant?.name ?? profile.assistant?.assistantName,
    assistantTone: profile.assistant?.tone,
    assistantRole: profile.assistant?.role,
    humorEnabled: profile.assistant?.humorEnabled,
    language: profile.languagePreference ?? "uk",
    userName: user?.name ?? "",
    gender: user?.gender ?? null,
    goal: profile.goal ?? user?.goal ?? "maintain",
    dietStyle: profile.dietStyle ?? "balanced",
    dailyCalories,
    caloriesConsumed: nutrients.calories,
    caloriesRemaining: dailyCalories - nutrients.calories,
    proteinConsumed: nutrients.protein,
    proteinTarget: Math.round(Number(profile.macroTargets?.protein ?? 0) || 0),
    fatConsumed: nutrients.fat,
    carbsConsumed: nutrients.carbs,
    mealEntriesToday: todayEntries.length,
    waterConsumedMl,
    waterTargetMl,
    latestWeight,
    weightChangeKg: latestWeight - firstWeight,
    weeklyCheckInDue: false,
    personalDetails: profile.personalDetails,
    womenHealth:
      user?.gender === "female" || hasWomenHealthContext(womenHealth)
        ? womenHealth
        : undefined,
    motivation: {
      points: Number(motivation.points) || 0,
      level: Number(motivation.level) || 1,
      completedTasks: Number(motivation.completedTasks) || 0,
      activeTasks: Array.isArray(motivation.activeTasks) ? motivation.activeTasks : [],
    },
    profile: {
      goal: profile.goal ?? user?.goal ?? "maintain",
      gender: user?.gender ?? null,
      dietStyle: profile.dietStyle ?? "balanced",
      latestWeight,
      weeklyCheckInDue: false,
    },
    nutritionState: {
      dailyCalories,
      caloriesConsumed: nutrients.calories,
      caloriesRemaining: dailyCalories - nutrients.calories,
      proteinConsumed: nutrients.protein,
      proteinTarget: Math.round(Number(profile.macroTargets?.protein ?? 0) || 0),
      fatConsumed: nutrients.fat,
      carbsConsumed: nutrients.carbs,
      waterConsumedMl,
      waterTargetMl,
    },
    behavior: {
      mealEntriesToday: todayEntries.length,
      waterLoggedToday: waterConsumedMl > 0,
      openMotivationTasks: Array.isArray(motivation.activeTasks)
        ? motivation.activeTasks.filter(
            (task) => !task?.completedAt && !task?.skippedWithDayOffAt
          ).length
        : 0,
      completedMotivationTasks: Number(motivation.completedTasks) || 0,
    },
  };
};

export const buildTelegramAssistantCapabilitiesMessage = (
  language = TELEGRAM_LANGUAGE_FALLBACK
) => {
  const copy = getTelegramCopy(language);
  const capabilityLines = buildAssistantWorkerToolLines(language);

  return [
    copy.capabilitiesTitle,
    "",
    ...capabilityLines,
    "",
    copy.commandsTitle,
    ...copy.commandLines,
  ].join("\n");
};

export const buildTelegramMainMenuMessage = (
  user = null,
  language = TELEGRAM_LANGUAGE_FALLBACK
) => {
  const copy = getTelegramCopy(language);

  return [
    `${copy.mainMenuGreeting}${user?.name ? `, ${user.name}` : ""}.`,
    "",
    copy.mainMenuTitle,
    copy.todayAction,
    copy.remindersAction,
    copy.waterAction,
    copy.nutritionAction,
    copy.addTaskAction,
    copy.addMedicationAction,
    "",
    copy.naturalLanguageHint,
  ].join("\n");
};

export const buildTelegramDailySummary = (
  snapshot = {},
  now = new Date(),
  language = TELEGRAM_LANGUAGE_FALLBACK
) => {
  const copy = getTelegramCopy(language);
  const profile = snapshot?.profile ?? {};
  const meal = snapshot?.meal ?? {};
  const water = snapshot?.water ?? {};
  const entries = getTodayMealEntries(meal, now);
  const nutrients = calculateMealTotalNutrients(entries);
  const waterConsumed = Number(water.consumedMl) || 0;
  const waterTarget = Number(water.dailyWaterGoal) || 0;
  const calorieTarget = Number(profile.dailyCalories) || 0;
  const fiber = Number(nutrients.fiber) || 0;

  return [
    copy.dailyTitle,
    "",
    copy.foodEntries(entries.length),
    copy.calories(
      formatNumber(nutrients.calories),
      formatNumber(calorieTarget),
      formatPercent(nutrients.calories, calorieTarget)
    ),
    copy.protein(formatNumber(nutrients.protein, 1)),
    copy.fat(formatNumber(nutrients.fat, 1)),
    copy.carbs(formatNumber(nutrients.carbs, 1)),
    copy.fiber(formatNumber(fiber, 1)),
    copy.waterLine(
      formatNumber(waterConsumed),
      formatNumber(waterTarget),
      formatPercent(waterConsumed, waterTarget)
    ),
    "",
    entries.length === 0 ? copy.firstDailyStep : copy.nextDailyStep,
  ].join("\n");
};

export const buildTelegramWaterSummary = (
  snapshot = {},
  language = TELEGRAM_LANGUAGE_FALLBACK
) => {
  const copy = getTelegramCopy(language);
  const water = snapshot?.water ?? {};
  const consumed = Number(water.consumedMl) || 0;
  const target = Number(water.dailyWaterGoal) || 0;
  const glassSize = Number(water.glassSizeMl) || 250;
  const remaining = Math.max(target - consumed, 0);

  return [
    copy.waterTodayTitle,
    "",
    copy.waterConsumed(formatNumber(consumed)),
    copy.waterTarget(formatNumber(target)),
    copy.progress(formatPercent(consumed, target)),
    remaining > 0
      ? copy.waterRemaining(formatNumber(remaining), Math.ceil(remaining / glassSize))
      : copy.waterClosed,
  ].join("\n");
};

export const buildTelegramNutritionSummary = (
  snapshot = {},
  now = new Date(),
  language = TELEGRAM_LANGUAGE_FALLBACK
) => {
  const copy = getTelegramCopy(language);
  const profile = snapshot?.profile ?? {};
  const entries = getTodayMealEntries(snapshot?.meal ?? {}, now);
  const nutrients = calculateMealTotalNutrients(entries);
  const calorieTarget = Number(profile.dailyCalories) || 0;

  return [
    copy.nutritionTitle,
    "",
    copy.calories(formatNumber(nutrients.calories), formatNumber(calorieTarget)),
    copy.protein(formatNumber(nutrients.protein, 1)),
    copy.fat(formatNumber(nutrients.fat, 1)),
    copy.carbs(formatNumber(nutrients.carbs, 1)),
    copy.sugars(formatNumber(nutrients.sugars, 1)),
    copy.fiber(formatNumber(nutrients.fiber, 1)),
    copy.sodium(formatNumber(nutrients.sodium, 0)),
    copy.calcium(formatNumber(nutrients.calcium, 0)),
    copy.iron(formatNumber(nutrients.iron, 1)),
  ].join("\n");
};

const normalizeTelegramPhotoRecognitionStatus = (status, language) => {
  const normalizedLanguage = normalizeTelegramLanguage(language);
  const normalizedStatus = String(status ?? "").trim();

  if (normalizedLanguage === "pl") {
    return (
      {
        recognized: "rozpoznano",
        needs_review: "wymaga sprawdzenia",
        needs_better_photo: "potrzebne lepsze zdjęcie",
      }[normalizedStatus] ?? "wymaga sprawdzenia"
    );
  }

  if (normalizedLanguage === "en") {
    return (
      {
        recognized: "recognized",
        needs_review: "needs review",
        needs_better_photo: "needs a better photo",
      }[normalizedStatus] ?? "needs review"
    );
  }

  return (
    {
      recognized: "розпізнано",
      needs_review: "потрібна перевірка",
      needs_better_photo: "потрібне краще фото",
    }[normalizedStatus] ?? "потрібна перевірка"
  );
};

const getPhotoSuggestionCalories = (suggestion) => {
  const quantityGrams = Number(suggestion?.quantityGrams) || 0;
  const caloriesPer100g = Number(suggestion?.estimatedNutritionPer100g?.calories) || 0;

  return Math.round((quantityGrams / 100) * caloriesPer100g);
};

export const buildTelegramPhotoMealDraftMessage = (
  analysis = {},
  language = TELEGRAM_LANGUAGE_FALLBACK
) => {
  const copy = getTelegramCopy(language);
  const items = Array.isArray(analysis.items) ? analysis.items : [];
  const cautions = Array.isArray(analysis.cautions) ? analysis.cautions.filter(Boolean) : [];
  const questions = Array.isArray(analysis.hiddenIngredientQuestions)
    ? analysis.hiddenIngredientQuestions.filter(Boolean)
    : [];
  const status = normalizeTelegramPhotoRecognitionStatus(
    analysis.recognitionStatus,
    language
  );
  const confidence = Math.max(
    0,
    Math.min(Math.round((Number(analysis.confidence) || 0) * 100), 100)
  );
  const dishName = toTrimmedString(analysis.dishName, "meal");
  const itemLines = items.slice(0, 6).map((item) => {
    const quantity = Math.round(Number(item?.quantityGrams) || 0);
    const calories = getPhotoSuggestionCalories(item);

    return `• ${toTrimmedString(item?.name, "Food")}: ${quantity} g, ~${calories} kcal`;
  });

  return [
    copy.photoMealDraftTitle(dishName),
    copy.photoMealDraftSubtitle(status, confidence),
    "",
    copy.photoMealItemsTitle,
    ...(itemLines.length ? itemLines : [copy.photoMealNoItems]),
    ...(questions.length
      ? ["", copy.photoMealQuestionsTitle, ...questions.slice(0, 3).map((item) => `• ${item}`)]
      : []),
    ...(cautions.length
      ? ["", copy.photoMealCautionsTitle, ...cautions.slice(0, 3).map((item) => `• ${item}`)]
      : []),
    "",
    copy.photoMealReviewRequired,
  ].join("\n");
};

const normalizeTelegramPhotoIntakeKindLabel = (kind, language = TELEGRAM_LANGUAGE_FALLBACK) => {
  const labels = {
    uk: {
      food: "їжа",
      blood_pressure: "тиск",
      medication: "ліки",
      prescription: "рецепт",
      health_document: "медичний документ",
      unknown: "невідомо",
    },
    pl: {
      food: "jedzenie",
      blood_pressure: "ciśnienie",
      medication: "leki",
      prescription: "recepta",
      health_document: "dokument zdrowotny",
      unknown: "nieznane",
    },
    en: {
      food: "food",
      blood_pressure: "blood pressure",
      medication: "medication",
      prescription: "prescription",
      health_document: "health document",
      unknown: "unknown",
    },
  };

  return labels[normalizeTelegramLanguage(language)]?.[kind] ?? labels.en.unknown;
};

export const buildTelegramPhotoIntakeDraftMessage = (
  analysis = {},
  language = TELEGRAM_LANGUAGE_FALLBACK
) => {
  const copy = getTelegramPhotoIntakeCopy(language);
  const kind = normalizeTelegramPhotoIntakeKindLabel(analysis.kind, language);
  const confidence = Math.max(
    0,
    Math.min(Math.round((Number(analysis.confidence) || 0) * 100), 100)
  );
  const bloodPressure = analysis.bloodPressure ?? {};
  const bloodPressureLines =
    analysis.kind === "blood_pressure"
      ? [
          "",
          copy.bloodPressureTitle,
          `• ${copy.systolic}: ${bloodPressure.systolic ?? "?"} ${bloodPressure.unit ?? "mmHg"}`,
          `• ${copy.diastolic}: ${bloodPressure.diastolic ?? "?"} ${bloodPressure.unit ?? "mmHg"}`,
          `• ${copy.pulse}: ${bloodPressure.pulse ?? "?"}`,
          ...(toTrimmedString(bloodPressure.measuredAtText)
            ? [`• ${copy.measuredAt}: ${bloodPressure.measuredAtText}`]
            : []),
        ]
      : [];
  const medicationLines = Array.isArray(analysis.medications)
    ? analysis.medications.slice(0, 6).map((item) => {
        const details = [
          toTrimmedString(item?.doseText),
          toTrimmedString(item?.scheduleText),
          toTrimmedString(item?.routeText),
        ].filter(Boolean);

        return `• ${toTrimmedString(item?.name, "Medication")}${details.length ? ` — ${details.join("; ")}` : ""}`;
      })
    : [];
  const visibleText = Array.isArray(analysis.visibleText) ? analysis.visibleText : [];
  const questions = Array.isArray(analysis.questions) ? analysis.questions : [];
  const cautions = Array.isArray(analysis.cautions) ? analysis.cautions : [];

  return [
    `${copy.received} ${toTrimmedString(analysis.title, "")}`.trim(),
    copy.status(kind, confidence),
    "",
    toTrimmedString(analysis.summary, copy.notSaved),
    ...bloodPressureLines,
    ...(medicationLines.length
      ? ["", copy.medicationsTitle, ...medicationLines]
      : []),
    ...(visibleText.length
      ? ["", copy.visibleTextTitle, ...visibleText.slice(0, 4).map((item) => `• ${item}`)]
      : []),
    ...(questions.length
      ? ["", copy.questionsTitle, ...questions.slice(0, 4).map((item) => `• ${item}`)]
      : []),
    ...(cautions.length
      ? ["", copy.cautionsTitle, ...cautions.slice(0, 4).map((item) => `• ${item}`)]
      : []),
    "",
    copy.notSaved,
  ].join("\n");
};

const buildTelegramPhotoMealKeyboard = ({ language, appBaseUrl }) => {
  const baseUrl = toTrimmedString(appBaseUrl);

  if (!baseUrl) {
    return undefined;
  }

  let url = "";

  try {
    url = new URL("/meals?mode=photo&source=telegram", baseUrl).toString();
  } catch {
    return undefined;
  }

  return {
    reply_markup: {
      inline_keyboard: [[{ text: getTelegramCopy(language).photoMealOpenAppButton, url }]],
    },
  };
};

const toBloodPressureCallbackNumber = (value, min, max) => {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return null;
  }

  const rounded = Math.round(number);
  return rounded >= min && rounded <= max ? rounded : null;
};

const createTelegramBloodPressureEntryId = () =>
  `telegram-bp-${crypto.randomUUID()}`;

const buildTelegramPhotoIntakeKeyboard = ({ analysis, language }) => {
  if (analysis?.kind !== "blood_pressure") {
    return undefined;
  }

  const systolic = toBloodPressureCallbackNumber(analysis.bloodPressure?.systolic, 40, 260);
  const diastolic = toBloodPressureCallbackNumber(analysis.bloodPressure?.diastolic, 30, 180);
  const pulse = toBloodPressureCallbackNumber(analysis.bloodPressure?.pulse, 25, 240) ?? 0;

  if (systolic === null || diastolic === null) {
    return undefined;
  }

  return {
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: getTelegramPhotoIntakeCopy(language).saveBloodPressureButton,
            callback_data: `bp:save:${systolic}:${diastolic}:${pulse}`,
          },
        ],
      ],
    },
  };
};

const buildTelegramBloodPressureSavedMessage = (entry, language) => {
  const systolic = Number(entry?.systolic);
  const diastolic = Number(entry?.diastolic);
  const pulse = Number(entry?.pulse);
  const pulseText = Number.isFinite(pulse) ? `, ${getTelegramPhotoIntakeCopy(language).pulse}: ${pulse}` : "";
  const valueText = `${systolic}/${diastolic} mmHg${pulseText}`;

  switch (normalizeTelegramLanguage(language)) {
    case "pl":
      return [
        `Zapisano pomiar: ${valueText}.`,
        "To jest dziennik pomiarów, nie diagnoza. Przy nietypowych objawach albo bardzo wysokich wynikach skontaktuj się z lekarzem.",
      ].join("\n");
    case "en":
      return [
        `Saved reading: ${valueText}.`,
        "This is a measurement log, not a diagnosis. If symptoms are unusual or the reading is very high, contact a clinician.",
      ].join("\n");
    case "uk":
    default:
      return [
        `Збережено показник: ${valueText}.`,
        "Це журнал вимірювань, не діагноз. Якщо є незвичні симптоми або дуже високі значення, зверніться до лікаря.",
      ].join("\n");
  }
};

const getLargestTelegramPhoto = (ctx) => {
  const photos = Array.isArray(ctx?.message?.photo)
    ? ctx.message.photo
    : Array.isArray(ctx?.update?.message?.photo)
      ? ctx.update.message.photo
      : [];

  return photos
    .filter((photo) => toTrimmedString(photo?.file_id))
    .sort((left, right) => {
      const leftScore =
        Number(left?.file_size) ||
        Math.max(Number(left?.width) || 0, 1) * Math.max(Number(left?.height) || 0, 1);
      const rightScore =
        Number(right?.file_size) ||
        Math.max(Number(right?.width) || 0, 1) * Math.max(Number(right?.height) || 0, 1);

      return rightScore - leftScore;
    })[0];
};

const withPhotoFetchTimeout = (promise) => {
  let timeoutId = null;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(
      () => reject(new Error("TELEGRAM_PHOTO_DOWNLOAD_TIMEOUT")),
      TELEGRAM_PHOTO_FETCH_TIMEOUT_MS
    );
  });

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
};

const downloadTelegramPhotoAsDataUrl = async ({ ctx, photo, fetchImplementation }) => {
  if (!photo?.file_id || typeof ctx?.telegram?.getFileLink !== "function") {
    throw new Error("TELEGRAM_PHOTO_FILE_UNAVAILABLE");
  }

  if (Number(photo.file_size) > TELEGRAM_PHOTO_MAX_BYTES) {
    throw new Error("TELEGRAM_PHOTO_TOO_LARGE");
  }

  const fileLink = await ctx.telegram.getFileLink(photo.file_id);
  const fileUrl = fileLink instanceof URL ? fileLink.toString() : String(fileLink ?? "");

  if (!fileUrl) {
    throw new Error("TELEGRAM_PHOTO_LINK_UNAVAILABLE");
  }

  if (typeof fetchImplementation !== "function") {
    throw new Error("TELEGRAM_PHOTO_FETCH_UNAVAILABLE");
  }

  const response = await withPhotoFetchTimeout(fetchImplementation(fileUrl));

  if (!response?.ok) {
    throw new Error("TELEGRAM_PHOTO_DOWNLOAD_FAILED");
  }

  const contentType = String(response.headers?.get?.("content-type") ?? "image/jpeg")
    .split(";")[0]
    .trim()
    .toLowerCase();
  const mimeFormat = TELEGRAM_PHOTO_MIME_BY_CONTENT_TYPE.get(contentType) ?? "jpeg";
  const arrayBuffer = await withPhotoFetchTimeout(response.arrayBuffer());
  const buffer = Buffer.from(arrayBuffer);

  if (!buffer.length || buffer.byteLength > TELEGRAM_PHOTO_MAX_BYTES) {
    throw new Error("TELEGRAM_PHOTO_TOO_LARGE");
  }

  return `data:image/${mimeFormat};base64,${buffer.toString("base64")}`;
};

export const createTelegramConnectToken = ({
  userId,
  secret,
  ttlMs,
  now = Date.now(),
}) => {
  const expiresAt = now + ttlMs;
  const compactToken = createTelegramSafeConnectToken({ userId, secret, expiresAt });

  if (compactToken) {
    return {
      token: compactToken,
      expiresAt,
    };
  }

  const encodedPayload = base64UrlEncodeJson({
    sub: userId,
    purpose: TELEGRAM_CONNECT_PURPOSE,
    iat: Math.floor(now / 1000),
    exp: Math.floor(expiresAt / 1000),
    nonce: crypto.randomBytes(16).toString("base64url"),
  });
  const signature = signPayload(encodedPayload, secret);

  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt,
  };
};

const verifyTelegramConnectTokenDetailed = ({
  token,
  secret,
  now = Date.now(),
}) => {
  if (typeof token !== "string" || !token.trim()) {
    return {
      ok: false,
      reason: "missing_token",
    };
  }

  if (
    token.startsWith(`${TELEGRAM_CONNECT_COMPACT_PREFIX}_`) ||
    token.startsWith(`${TELEGRAM_CONNECT_GENERIC_PREFIX}_`) ||
    token.startsWith("c1_") || token.startsWith("g1_")
  ) {
    return verifyCompactTelegramConnectToken({ token, secret, now });
  }

  if (!token.includes(".")) {
    return {
      ok: false,
      reason: "invalid_legacy_shape",
    };
  }

  const [encodedPayload, signature] = token.split(".");

  if (!encodedPayload || !signature) {
    return {
      ok: false,
      reason: "invalid_legacy_parts",
    };
  }

  const expectedSignature = signPayload(encodedPayload, secret);

  if (!timingSafeEqualString(signature, expectedSignature)) {
    return {
      ok: false,
      reason: "signature_mismatch",
    };
  }

  let payload = null;

  try {
    payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch {
    return {
      ok: false,
      reason: "decode_failed",
    };
  }

  if (
    !payload ||
    payload.purpose !== TELEGRAM_CONNECT_PURPOSE ||
    typeof payload.sub !== "string" ||
    typeof payload.exp !== "number" ||
    payload.exp * 1000 <= now
  ) {
    return {
      ok: false,
      reason:
        payload?.exp * 1000 <= now ? "expired" : "invalid_legacy_payload",
      decoded: {
        userId: typeof payload?.sub === "string" ? payload.sub : null,
        expiresAt: typeof payload?.exp === "number" ? payload.exp * 1000 : null,
        purpose: payload?.purpose ?? null,
      },
    };
  }

  return {
    ok: true,
    userId: payload.sub,
    expiresAt: payload.exp * 1000,
    decoded: {
      userId: payload.sub,
      expiresAt: payload.exp * 1000,
      purpose: payload.purpose,
    },
  };
};

export const verifyTelegramConnectToken = (payload) => {
  const result = verifyTelegramConnectTokenDetailed(payload);

  return result.ok
    ? {
        userId: result.userId,
        expiresAt: result.expiresAt,
      }
    : null;
};

export const createTelegramService = ({
  config,
  authRepository,
  stateService = null,
  reminderService = null,
  medicationReminderService = null,
  assistantAgent = null,
  aiService = null,
  photoAnalysisService = null,
  telegramPhotoIntakeService = null,
  fetchImplementation = globalThis.fetch,
  logger = console,
  TelegrafClass = Telegraf,
} = {}) => {
  const reminders = reminderService ?? medicationReminderService;
  const botUsername = normalizeBotUsername(config?.telegramBotUsername);
  const botToken = toTrimmedString(config?.telegramBotToken) || null;
  const configured = Boolean(botToken && botUsername);
  const telegramAssistantMedia = config?.telegramAssistantMedia ?? {};
  let bot = null;
  let launchPromise = null;
  let launched = false;
  let startRetryTimeout = null;
  let isStopping = false;
  let lastStartAttemptAt = null;
  let lastStartedAt = null;
  let lastStartError = null;
  let medicationReminderRuntime = null;

  const getBot = () => {
    if (!configured) {
      return null;
    }

    if (bot) {
      return bot;
    }

    bot = new TelegrafClass(botToken);
    registerBotHandlers(bot);
    return bot;
  };

  const writeAuditLog = async ({ user, action, details = null }) => {
    await authRepository?.createAuditLog?.({
      id: `audit-${crypto.randomUUID()}`,
      actorUserId: user?.id ?? null,
      actorRole: user?.role ?? "USER",
      action,
      targetType: "user",
      targetId: user?.id ?? null,
      details,
      createdAt: new Date().toISOString(),
    });
  };

  const getUserByTelegramChatId = async (telegramChatId) =>
    authRepository?.findUserByTelegramChatId?.(String(telegramChatId)) ?? null;

  const getCurrentUserRecord = async (currentUser) => {
    if (!currentUser?.id) {
      return currentUser;
    }

    return (await authRepository.findUserById?.(currentUser.id)) ?? currentUser;
  };

  const getConnectedUser = async (ctx) => {
    const chatId = getTelegramChatIdFromContext(ctx);
    const user = chatId ? await getUserByTelegramChatId(chatId) : null;

    if (!user) {
      await ctx.reply(getTelegramCopy(getTelegramLanguageFromContext(ctx)).notConnected);
      return null;
    }

    return user;
  };

  const buildTelegramAssistantContext = async (user) => {
    const fallbackContext = {
      interactionChannel: "telegram",
      language: normalizeTelegramLanguage(user?.languagePreference),
      userName: user?.name ?? "",
      gender: user?.gender ?? null,
      goal: user?.goal ?? "maintain",
    };

    if (!stateService?.getSnapshot) {
      return fallbackContext;
    }

    try {
      const snapshot = await stateService.getSnapshot(user);
      return {
        ...fallbackContext,
        ...buildTelegramAssistantContextFromSnapshot({ user, snapshot }),
      };
    } catch (error) {
      logger.warn?.("[telegram] assistant context snapshot unavailable", {
        provider: "telegram",
        code: toSafeErrorCode(error),
        message: toSafeErrorMessage(error),
      });
      return fallbackContext;
    }
  };

  const getTelegramUserLanguage = async (user) => {
    const fallbackLanguage = normalizeTelegramLanguage(user?.languagePreference);

    if (!stateService?.getSnapshot || !user) {
      return fallbackLanguage;
    }

    try {
      const snapshot = await stateService.getSnapshot(user);
      return getTelegramLanguageFromSnapshot(snapshot);
    } catch (error) {
      logger.warn?.("[telegram] profile language snapshot unavailable", {
        provider: "telegram",
        code: toSafeErrorCode(error),
        message: toSafeErrorMessage(error),
      });
      return fallbackLanguage;
    }
  };

  const getAssistantReactionMedia = (mood) => {
    const media = telegramAssistantMedia?.[mood];

    if (
      !media ||
      !toTrimmedString(media.value) ||
      (media.type !== "animation" && media.type !== "sticker")
    ) {
      return null;
    }

    return {
      type: media.type,
      value: toTrimmedString(media.value),
    };
  };

  const sendAssistantReaction = async (ctx, mood) => {
    const media = getAssistantReactionMedia(mood);

    if (!media) {
      return false;
    }

    try {
      if (media.type === "animation" && typeof ctx.replyWithAnimation === "function") {
        await ctx.replyWithAnimation(media.value);
        return true;
      }

      if (media.type === "sticker" && typeof ctx.replyWithSticker === "function") {
        await ctx.replyWithSticker(media.value);
        return true;
      }
    } catch (error) {
      logger.warn?.("[telegram] assistant reaction failed", {
        provider: "telegram",
        mood,
        type: media.type,
        code: toSafeErrorCode(error),
        message: toSafeErrorMessage(error),
      });
    }

    return false;
  };

  const sendAssistantReactionToChat = async (chatId, mood) => {
    const media = getAssistantReactionMedia(mood);

    if (!media || !configured) {
      return false;
    }

    try {
      const telegram = getBot()?.telegram;

      if (media.type === "animation" && typeof telegram?.sendAnimation === "function") {
        await telegram.sendAnimation(String(chatId), media.value);
        return true;
      }

      if (media.type === "sticker" && typeof telegram?.sendSticker === "function") {
        await telegram.sendSticker(String(chatId), media.value);
        return true;
      }
    } catch (error) {
      logger.warn?.("[telegram] assistant chat reaction failed", {
        provider: "telegram",
        mood,
        type: media.type,
        code: toSafeErrorCode(error),
        message: toSafeErrorMessage(error),
      });
    }

    return false;
  };

  const replyWithSnapshot = async (ctx, buildMessage) => {
    const user = await getConnectedUser(ctx);

    if (!user) {
      return;
    }

    if (!stateService?.getSnapshot) {
      await ctx.reply(getTelegramCopy(await getTelegramUserLanguage(user)).profileDataUnavailable);
      return;
    }

    const snapshot = await stateService.getSnapshot(user);
    const language = getTelegramLanguageFromSnapshot(snapshot);
    await ctx.reply(buildMessage(snapshot, language));
  };

  const replyWithWaterSnapshot = async (ctx) => {
    const user = await getConnectedUser(ctx);

    if (!user) {
      return;
    }

    if (!stateService?.getSnapshot) {
      await ctx.reply(getTelegramCopy(await getTelegramUserLanguage(user)).waterDataUnavailable);
      return;
    }

    const snapshot = await stateService.getSnapshot(user);
    const language = getTelegramLanguageFromSnapshot(snapshot);
    await ctx.reply(
      buildTelegramWaterSummary(snapshot, language),
      buildTelegramWaterActionKeyboard({ language })
    );
  };

  const replyWithReminderList = async (ctx) => {
    const user = await getConnectedUser(ctx);

    if (!user) {
      return;
    }
    const language = await getTelegramUserLanguage(user);
    const copy = getTelegramCopy(language);

    if (!reminders?.getUserReminders) {
      await ctx.reply(copy.remindersDataUnavailable);
      return;
    }

    await ctx.reply(buildReminderListMessage(reminders.getUserReminders(user), language));
  };

  const getPhotoMealProfileState = async (user) => {
    if (stateService?.getProfileState) {
      return stateService.getProfileState(user);
    }

    if (stateService?.getSnapshot) {
      return (await stateService.getSnapshot(user))?.profile ?? {};
    }

    return {};
  };

  const getPhotoMealState = async (user) => {
    if (stateService?.getMealState) {
      return stateService.getMealState(user);
    }

    if (stateService?.getSnapshot) {
      return (await stateService.getSnapshot(user))?.meal ?? {};
    }

    return {};
  };

  const saveTelegramBloodPressureReading = async ({
    user,
    systolic,
    diastolic,
    pulse,
  }) => {
    if (!stateService?.getProfileState || !stateService?.saveProfileState) {
      return { ok: false, code: "PROFILE_STATE_UNAVAILABLE" };
    }

    const normalizedSystolic = toBloodPressureCallbackNumber(systolic, 40, 260);
    const normalizedDiastolic = toBloodPressureCallbackNumber(diastolic, 30, 180);
    const normalizedPulse = toBloodPressureCallbackNumber(pulse, 25, 240);

    if (normalizedSystolic === null || normalizedDiastolic === null) {
      return { ok: false, code: "INVALID_BLOOD_PRESSURE" };
    }

    const meta = await stateService.getSnapshotMeta?.(user);
    const profileState = await stateService.getProfileState(user);
    const recordedAt = new Date().toISOString();
    const entry = {
      id: createTelegramBloodPressureEntryId(),
      recordedAt,
      systolic: normalizedSystolic,
      diastolic: normalizedDiastolic,
      pulse: normalizedPulse,
      unit: "mmHg",
      note: "Telegram photo confirmation",
      source: "telegram_photo",
    };
    const history = Array.isArray(profileState?.bloodPressureHistory)
      ? profileState.bloodPressureHistory
      : [];
    const nextProfileState = {
      ...profileState,
      bloodPressureHistory: [...history, entry].slice(-180),
    };

    await stateService.saveProfileState(user, nextProfileState, {
      source: "telegram-photo-blood-pressure",
      ...(meta?.updatedAt ? { baseVersion: meta.updatedAt } : {}),
    });

    const confirmedProfileState = await stateService.getProfileState(user);
    const confirmedEntry = Array.isArray(confirmedProfileState?.bloodPressureHistory)
      ? confirmedProfileState.bloodPressureHistory.find((item) => item?.id === entry.id)
      : null;

    return confirmedEntry
      ? { ok: true, entry: confirmedEntry }
      : { ok: false, code: "BLOOD_PRESSURE_NOT_CONFIRMED" };
  };

  const replyWithPhotoIntakeDraft = async (ctx) => {
    const user = await getConnectedUser(ctx);

    if (!user) {
      return;
    }

    const language = await getTelegramUserLanguage(user);
    const copy = getTelegramCopy(language);
    const photo = getLargestTelegramPhoto(ctx);

    if (!photo) {
      await ctx.reply(copy.photoMealMissing);
      return;
    }

    const analyzer = telegramPhotoIntakeService?.analyzePhoto
      ? telegramPhotoIntakeService
      : photoAnalysisService?.analyzePhoto
        ? {
            analyzePhoto: async (profileState, requestBody, context) => ({
              kind: "food",
              food: await photoAnalysisService.analyzePhoto(profileState, requestBody, context),
            }),
          }
        : null;

    if (!analyzer?.analyzePhoto) {
      await sendAssistantReaction(ctx, "error");
      await ctx.reply(getTelegramPhotoIntakeCopy(language).photoUnavailable);
      return;
    }

    try {
      await sendAssistantReaction(ctx, "thinking");
      const imageDataUrl = await downloadTelegramPhotoAsDataUrl({
        ctx,
        photo,
        fetchImplementation,
      });
      const [profileState, mealState] = await Promise.all([
        getPhotoMealProfileState(user),
        getPhotoMealState(user),
      ]);
      const caption = toTrimmedString(ctx?.message?.caption ?? ctx?.update?.message?.caption);
      const analysis = await analyzer.analyzePhoto(
        profileState,
        {
          imageDataUrl,
          mealType: "meal",
          language,
          caption,
        },
        { mealState }
      );

      await sendAssistantReaction(ctx, "success");
      const isFood = analysis?.kind === "food";
      const replyOptions = isFood
        ? buildTelegramPhotoMealKeyboard({
            language,
            appBaseUrl: config?.appBaseUrl,
          })
        : buildTelegramPhotoIntakeKeyboard({ analysis, language });
      const replyText = isFood
        ? buildTelegramPhotoMealDraftMessage(analysis.food ?? analysis, language)
        : buildTelegramPhotoIntakeDraftMessage(analysis, language);

      if (replyOptions) {
        await ctx.reply(replyText, replyOptions);
      } else {
        await ctx.reply(replyText);
      }
    } catch (error) {
      logger.warn?.("[telegram] photo meal analysis failed", {
        provider: "telegram",
        code: toSafeErrorCode(error),
        message: toSafeErrorMessage(error),
      });
      await sendAssistantReaction(ctx, "error");
      await ctx.reply(getTelegramPhotoIntakeCopy(language).photoFailed);
    }
  };

  const getWaterRetryAmountFromAgentResult = (agentResult) => {
    const amountMl = Number(agentResult?.intent?.entities?.amountMl);

    return Number.isFinite(amountMl) && amountMl > 0 ? Math.round(amountMl) : null;
  };

  const getConfirmedAgentAction = (agentResult, actionId) =>
    Array.isArray(agentResult?.actions)
      ? agentResult.actions.find(
          (action) =>
            action?.id === actionId &&
            (action?.receipt?.confirmed === true || action?.ok === true)
        ) ?? null
      : null;

  const getTelegramAgentReplyOptions = (agentResult, language = TELEGRAM_LANGUAGE_FALLBACK) => {
    const intent = agentResult?.intent?.intent;

    if (intent === "show_water_status") {
      return buildTelegramWaterActionKeyboard({ language });
    }

    if (intent !== "add_water") {
      return undefined;
    }

    const waterAction = getConfirmedAgentAction(agentResult, "add_water");

    return waterAction
      ? buildTelegramWaterActionKeyboard({ language })
      : buildTelegramWaterActionKeyboard({
          language,
          retryAmountMl: getWaterRetryAmountFromAgentResult(agentResult),
        });
  };

  const runTelegramAgentAction = async ({ ctx, user, message }) => {
    const language = await getTelegramUserLanguage(user);
    const copy = getTelegramCopy(language);

    if (!assistantAgent?.run) {
      await sendAssistantReaction(ctx, "error");
      await ctx.reply(copy.assistantUnavailable);
      return null;
    }

    await sendAssistantReaction(ctx, "thinking");

    const agentResult = await assistantAgent.run({
      user,
      message,
      context: await buildTelegramAssistantContext(user),
    });

    if (!agentResult?.handled) {
      await sendAssistantReaction(ctx, "error");
      await ctx.reply(copy.assistantSafeFailure);
      return agentResult ?? null;
    }

    const hasConfirmedAction =
      Array.isArray(agentResult.actions) &&
      agentResult.actions.some(
        (action) => action?.receipt?.confirmed === true || action?.ok === true
      );

    await sendAssistantReaction(ctx, hasConfirmedAction ? "success" : "error");

    const replyOptions = getTelegramAgentReplyOptions(agentResult, language);

    if (replyOptions) {
      await ctx.reply(agentResult.text, replyOptions);
    } else {
      await ctx.reply(agentResult.text);
    }

    return agentResult;
  };

  const replyWithAiAssistant = async ({ ctx, user, message, skipThinkingReaction = false }) => {
    const language = await getTelegramUserLanguage(user);
    const copy = getTelegramCopy(language);

    if (!aiService?.askQuestion) {
      await sendAssistantReaction(ctx, "error");
      await ctx.reply(copy.aiUnavailableLines.join("\n"));
      return null;
    }

    try {
      if (!skipThinkingReaction) {
        await sendAssistantReaction(ctx, "thinking");
      }

      const result = await aiService.askQuestion(user, {
        question: message,
        context: await buildTelegramAssistantContext(user),
      });

      await ctx.reply(result.text);
      return result;
    } catch (error) {
      logger.warn?.("[telegram] ai assistant reply failed", {
        provider: "telegram",
        code: toSafeErrorCode(error),
        message: toSafeErrorMessage(error),
      });
      await sendAssistantReaction(ctx, "error");
      await ctx.reply(copy.aiTemporaryUnavailable);
      return null;
    }
  };

  const replyWithMainMenu = async (ctx, user = null) => {
    const language = await getTelegramUserLanguage(user);
    await sendAssistantReaction(ctx, "greeting");
    await ctx.reply(
      buildTelegramMainMenuMessage(user, language),
      buildTelegramMainMenuKeyboard(language)
    );
  };

  const handleTelegramMainMenuText = async (ctx, message) => {
    const command = getTelegramMainMenuCommandFromText(message);

    if (!command) {
      return false;
    }

    const user = await getConnectedUser(ctx);

    if (!user) {
      return true;
    }

    if (command === "menu") {
      await replyWithMainMenu(ctx, user);
      return true;
    }

    if (command === "help") {
      const language = await getTelegramUserLanguage(user);
      await sendAssistantReaction(ctx, "greeting");
      await ctx.reply(
        buildTelegramAssistantCapabilitiesMessage(language),
        buildTelegramMainMenuKeyboard(language)
      );
      return true;
    }

    if (command === "today") {
      await replyWithSnapshot(ctx, (snapshot, language) =>
        buildTelegramDailySummary(snapshot, new Date(), language)
      );
      return true;
    }

    if (command === "water") {
      await replyWithWaterSnapshot(ctx);
      return true;
    }

    if (command === "reminders") {
      await replyWithReminderList(ctx);
      return true;
    }

    if (command === "nutrition") {
      await replyWithSnapshot(ctx, (snapshot, language) =>
        buildTelegramNutritionSummary(snapshot, new Date(), language)
      );
      return true;
    }

    if (command === "profile") {
      const language = await getTelegramUserLanguage(user);
      await ctx.reply(getTelegramCopy(language).profileConnected(user.name));
      return true;
    }

    return false;
  };

  const getMedicationReminderRuntime = () => {
    if (!medicationReminderRuntime) {
      medicationReminderRuntime = createTelegramMedicationReminderRuntime({
        configured,
        authRepository,
        reminderService: reminders,
        getConnectedUser,
        getUserLanguage: getTelegramUserLanguage,
        getMealState: (user) => stateService?.getMealState?.(user),
        writeAuditLog,
        sendTelegramMessage,
        logger,
      });
    }

    return medicationReminderRuntime;
  };

  const registerBotHandlers = (nextBot) => {
    nextBot.start(async (ctx) => {
      const { payload: payloadToken, source: payloadSource } =
        extractTelegramStartPayload(ctx);
      const chatId = ctx.chat?.id === undefined ? null : String(ctx.chat.id);
      const telegramLanguage = getTelegramLanguageFromContext(ctx);
      const telegramCopy = getTelegramCopy(telegramLanguage);

      if ((ctx.chat?.type && ctx.chat.type !== "private") || Number(chatId) <= 0) {
        await ctx.reply(telegramCopy.privateChatRequired);
        return;
      }

      logger.info?.("[telegram] connect payload received", {
        provider: "telegram",
        chatId: maskTelegramChatId(chatId),
        source: payloadSource,
        hasPayload: Boolean(payloadToken),
        payload: maskTelegramPayload(payloadToken),
      });

      if (!payloadToken) {
        const connectedUser = chatId ? await getUserByTelegramChatId(chatId) : null;

        if (connectedUser) {
          const language = await getTelegramUserLanguage(connectedUser);
          const copy = getTelegramCopy(language);

          await ctx.reply(
            [
              copy.alreadyConnected(connectedUser.name),
              "",
              buildTelegramAssistantCapabilitiesMessage(language),
            ].join("\n")
          );
          await replyWithMainMenu(ctx, connectedUser);
          return;
        }

        await ctx.reply(
          [
            telegramCopy.connectLinkRequired,
            "",
            telegramCopy.connectLinkPath,
            telegramCopy.plainStartDoesNotConnect,
          ].join("\n")
        );
        return;
      }

      const verifiedToken = verifyTelegramConnectTokenDetailed({
        token: payloadToken,
        secret: config.jwtSecret,
      });

      logger.info?.("[telegram] connect payload verification result", {
        provider: "telegram",
        ok: Boolean(verifiedToken.ok),
        reason: verifiedToken.reason ?? null,
        decoded: verifiedToken.decoded
          ? {
              prefix: verifiedToken.decoded.prefix ?? "legacy",
              purpose: verifiedToken.decoded.purpose ?? null,
              userId: verifiedToken.decoded.userId ?? null,
              expiresAt: verifiedToken.decoded.expiresAt
                ? new Date(verifiedToken.decoded.expiresAt).toISOString()
                : null,
            }
          : null,
      });

      if (!verifiedToken.ok) {
        await sendAssistantReaction(ctx, "error");
        await ctx.reply(telegramCopy.expiredConnectLink);
        return;
      }

      const user = await authRepository.findUserById(verifiedToken.userId);

      logger.info?.("[telegram] connect user lookup result", {
        provider: "telegram",
        userId: verifiedToken.userId,
        found: Boolean(user),
        chatId: maskTelegramChatId(chatId),
      });

      if (!user || !chatId) {
        await sendAssistantReaction(ctx, "error");
        await ctx.reply(telegramCopy.connectAccountNotFound);
        return;
      }

      let updatedUser = null;
      try {
        updatedUser = await authRepository.updateUserTelegramConnection?.({
          userId: user.id,
          telegramChatId: chatId,
          telegramConnectedAt: new Date().toISOString(),
          connectTokenHash: crypto.createHash("sha256").update(payloadToken).digest("hex"),
        });
      } catch (error) {
        logger.warn?.("[telegram] connect save rejected", { code: toSafeErrorCode(error) });
      }
      const telegramPersisted =
        updatedUser?.id === user.id && (
          String(updatedUser?.telegramChatId ?? "") === chatId ||
          String(updatedUser?.telegramId ?? "") === chatId
        );

      logger.info?.("[telegram] connect database update result", {
        provider: "telegram",
        userId: user.id,
        linkedUserId: updatedUser?.id ?? null,
        chatId: maskTelegramChatId(chatId),
        updated: Boolean(updatedUser),
        persisted: telegramPersisted,
        connectedAt: updatedUser?.telegramConnectedAt ?? null,
      });

      if (!updatedUser || !telegramPersisted) {
        logger.warn?.("[telegram] connect database update failed", {
          provider: "telegram",
          userId: user.id,
          chatId: maskTelegramChatId(chatId),
          updated: Boolean(updatedUser),
          persisted: telegramPersisted,
        });
        const language = await getTelegramUserLanguage(user);
        await sendAssistantReaction(ctx, "error");
        await ctx.reply(getTelegramCopy(language).connectSaveFailed);
        return;
      }

      await writeAuditLog({
        user: updatedUser,
        action: "telegram.connected",
        details: { provider: "telegram" },
      });

      const language = await getTelegramUserLanguage(updatedUser);
      await sendAssistantReaction(ctx, "success");
      await ctx.reply(getTelegramCopy(language).connectedSuccess);
      await replyWithMainMenu(ctx, updatedUser);
    });

    nextBot.command("menu", async (ctx) => {
      const user = await getConnectedUser(ctx);

      if (!user) {
        return;
      }

      await replyWithMainMenu(ctx, user);
    });

    nextBot.command("help", async (ctx) => {
      const chatId = getTelegramChatIdFromContext(ctx);
      const user = chatId ? await getUserByTelegramChatId(chatId) : null;
      const language = user
        ? await getTelegramUserLanguage(user)
        : getTelegramLanguageFromContext(ctx);
      await sendAssistantReaction(ctx, "greeting");
      await ctx.reply(
        buildTelegramAssistantCapabilitiesMessage(language),
        buildTelegramMainMenuKeyboard(language)
      );
    });

    nextBot.command("today", async (ctx) => {
      await replyWithSnapshot(ctx, (snapshot, language) =>
        buildTelegramDailySummary(snapshot, new Date(), language)
      );
    });

    nextBot.command("water", async (ctx) => {
      await replyWithWaterSnapshot(ctx);
    });

    nextBot.command("nutrition", async (ctx) => {
      await replyWithSnapshot(ctx, (snapshot, language) =>
        buildTelegramNutritionSummary(snapshot, new Date(), language)
      );
    });

    nextBot.command("profile", async (ctx) => {
      const chatId = ctx.chat?.id === undefined ? null : String(ctx.chat.id);
      const user = chatId ? await getUserByTelegramChatId(chatId) : null;
      const language = user
        ? await getTelegramUserLanguage(user)
        : getTelegramLanguageFromContext(ctx);
      const copy = getTelegramCopy(language);

      if (!user) {
        await ctx.reply(copy.notConnected);
        return;
      }

      await ctx.reply(copy.profileConnected(user.name));
    });

    nextBot.command("disconnect", async (ctx) => {
      const chatId = ctx.chat?.id === undefined ? null : String(ctx.chat.id);
      const language = getTelegramLanguageFromContext(ctx);
      const copy = getTelegramCopy(language);

      if (!chatId) {
        await ctx.reply(copy.chatUnknown);
        return;
      }

      const user = await authRepository.disconnectTelegramChat?.(chatId);
      const confirmedUser = user ? await authRepository.findUserById(user.id) : null;

      if (!confirmedUser || confirmedUser.telegramChatId || confirmedUser.telegramId) {
        await ctx.reply(copy.disconnectFailed);
        return;
      }

      await writeAuditLog({
        user: confirmedUser,
        action: "telegram.disconnected",
        details: { provider: "telegram", source: "bot" },
      });

      await ctx.reply(copy.disconnected);
    });

    getMedicationReminderRuntime().registerHandlers(nextBot);

    nextBot.action?.(/^water:(add|retry):(\d+)$/u, async (ctx) => {
      const action = String(ctx.match?.[1] ?? "");
      const amountMl = Math.max(Math.round(Number(ctx.match?.[2]) || 0), 0);
      const user = await getConnectedUser(ctx);

      if (!user) {
        await ctx.answerCbQuery?.(
          getTelegramCopy(getTelegramLanguageFromContext(ctx)).connectTelegramInProfile
        );
        return;
      }
      const language = await getTelegramUserLanguage(user);
      const copy = getTelegramCopy(language);

      if (!amountMl) {
        await ctx.answerCbQuery?.(copy.invalidWaterAmount);
        await ctx.reply(copy.waterAmountClarification);
        return;
      }

      const agentResult = await runTelegramAgentAction({
        ctx,
        user,
        message: `додай ${amountMl} мл води`,
      });
      const saved = Boolean(getConfirmedAgentAction(agentResult, "add_water"));

      await ctx.answerCbQuery?.(
        saved
          ? action === "retry"
            ? copy.waterSavedAfterRetry
            : copy.waterSaved
        : copy.waterSaveFailed
      );
    });

    nextBot.action?.(/^bp:save:(\d{2,3}):(\d{2,3}):(\d{1,3})$/u, async (ctx) => {
      const user = await getConnectedUser(ctx);

      if (!user) {
        await ctx.answerCbQuery?.(
          getTelegramCopy(getTelegramLanguageFromContext(ctx)).connectTelegramInProfile
        );
        return;
      }

      const language = await getTelegramUserLanguage(user);
      const copy = getTelegramPhotoIntakeCopy(language);
      const systolic = toBloodPressureCallbackNumber(ctx.match?.[1], 40, 260);
      const diastolic = toBloodPressureCallbackNumber(ctx.match?.[2], 30, 180);
      const pulseValue = toBloodPressureCallbackNumber(ctx.match?.[3], 0, 240);
      const pulse = pulseValue && pulseValue >= 25 ? pulseValue : null;

      if (systolic === null || diastolic === null) {
        await ctx.answerCbQuery?.(copy.bloodPressureInvalid);
        await ctx.reply?.(copy.bloodPressureInvalid);
        return;
      }

      await sendAssistantReaction(ctx, "thinking");
      const result = await saveTelegramBloodPressureReading({
        user,
        systolic,
        diastolic,
        pulse,
      });

      if (!result.ok) {
        await sendAssistantReaction(ctx, "error");
        await ctx.answerCbQuery?.(copy.bloodPressureSaveFailed);
        await ctx.reply?.(copy.bloodPressureSaveFailed);
        return;
      }

      await sendAssistantReaction(ctx, "success");
      await ctx.answerCbQuery?.(copy.bloodPressureSaved);
      await ctx.reply?.(buildTelegramBloodPressureSavedMessage(result.entry, language));
    });

    nextBot.action?.("water:status", async (ctx) => {
      const user = await getConnectedUser(ctx);

      if (!user) {
        await ctx.answerCbQuery?.(
          getTelegramCopy(getTelegramLanguageFromContext(ctx)).connectTelegramInProfile
        );
        return;
      }
      const language = await getTelegramUserLanguage(user);
      const copy = getTelegramCopy(language);

      const agentResult = await runTelegramAgentAction({
        ctx,
        user,
        message: "скільки води сьогодні",
      });

      await ctx.answerCbQuery?.(
        getConfirmedAgentAction(agentResult, "show_water_status")
          ? copy.waterStatusUpdated
          : copy.waterStatusUnavailable
      );
    });

    nextBot.on("photo", async (ctx) => {
      await replyWithPhotoIntakeDraft(ctx);
    });

    nextBot.on("text", async (ctx) => {
      const message = toTrimmedString(ctx.message?.text);

      if (!message || message.startsWith("/")) {
        return;
      }

      if (await handleTelegramMainMenuText(ctx, message)) {
        return;
      }

      const user = await getConnectedUser(ctx);

      if (!user) {
        return;
      }

      await sendAssistantReaction(ctx, "thinking");

      const agentResult = await assistantAgent?.run?.({
        user,
        message,
        context: await buildTelegramAssistantContext(user),
      });

      if (agentResult?.handled) {
        await sendAssistantReaction(ctx, "success");
        const language = await getTelegramUserLanguage(user);
        const replyOptions = getTelegramAgentReplyOptions(agentResult, language);

        if (replyOptions) {
          await ctx.reply(agentResult.text, replyOptions);
        } else {
          await ctx.reply(agentResult.text);
        }

        return;
      }

      await replyWithAiAssistant({ ctx, user, message, skipThinkingReaction: true });
    });

    nextBot.catch((error) => {
      logger.warn?.("[telegram] bot handler failed", {
        provider: "telegram",
        code: toSafeErrorCode(error),
        message: toSafeErrorMessage(error),
      });
    });
  };

  const createConnectLink = async (currentUser) => {
    if (!configured) {
      throw new AuthApiError(
        "TELEGRAM_NOT_CONFIGURED",
        "Telegram integration is not configured."
      );
    }

    const user = await getCurrentUserRecord(currentUser);
    const { token, expiresAt } = createTelegramConnectToken({
      userId: user.id,
      secret: config.jwtSecret,
      ttlMs: config.telegramConnectTokenTtlMs,
    });
    const saved = await authRepository.setUserTelegramConnectTokenHash?.({
      userId: user.id,
      tokenHash: crypto.createHash("sha256").update(token).digest("hex"),
    });
    if (!saved) {
      throw new AuthApiError("TELEGRAM_CONNECT_FAILED", "Could not create a Telegram connection link.");
    }

    logger.info?.("[telegram] connect link created", {
      provider: "telegram",
      userId: user.id,
      botUsername,
      token: maskTelegramPayload(token),
      telegramSafePayload: TELEGRAM_DEEP_LINK_PAYLOAD_PATTERN.test(token),
      maxPayloadLength: TELEGRAM_DEEP_LINK_MAX_PAYLOAD_LENGTH,
      expiresAt: new Date(expiresAt).toISOString(),
    });

    return {
      configured: true,
      connected: Boolean(user.telegramChatId),
      connectedAt: user.telegramConnectedAt ?? null,
      botUsername,
      url: `https://t.me/${botUsername}?start=${encodeURIComponent(token)}`,
      expiresAt: new Date(expiresAt).toISOString(),
    };
  };

  const getConnectionStatus = async (currentUser) => {
    const user = await getCurrentUserRecord(currentUser);

    return {
      configured,
      provider: "telegram",
      botUsername: configured ? botUsername : null,
      connected: Boolean(user?.telegramChatId),
      connectedAt: user?.telegramConnectedAt ?? null,
    };
  };

  const disconnectUser = async (currentUser) => {
    const updatedUser = await authRepository.disconnectUserTelegram?.(currentUser.id);
    if (!updatedUser || updatedUser.id !== currentUser.id || updatedUser.telegramChatId || updatedUser.telegramId) {
      throw new AuthApiError("TELEGRAM_DISCONNECT_FAILED", "Could not disconnect Telegram.");
    }
    const status = await getConnectionStatus(updatedUser);
    if (status.connected) {
      throw new AuthApiError("TELEGRAM_DISCONNECT_FAILED", "Could not disconnect Telegram.");
    }

    await writeAuditLog({
      user: updatedUser,
      action: "telegram.disconnected",
      details: { provider: "telegram", source: "web" },
    });

    return status;
  };

  const sendTelegramMessage = async (chatId, text, extra = undefined, options = {}) => {
    if (!configured) {
      return {
        ok: false,
        code: "TELEGRAM_NOT_CONFIGURED",
      };
    }

    try {
      if (options.assistantReactionMood) {
        await sendAssistantReactionToChat(chatId, options.assistantReactionMood);
      }

      await getBot().telegram.sendMessage(String(chatId), String(text), extra);
      return { ok: true };
    } catch (error) {
      logger.warn?.("[telegram] send failed", {
        provider: "telegram",
        code: toSafeErrorCode(error),
        message: toSafeErrorMessage(error),
      });

      return {
        ok: false,
        code: "TELEGRAM_SEND_FAILED",
      };
    }
  };

  const clearStartRetry = () => {
    if (startRetryTimeout) {
      clearTimeout(startRetryTimeout);
      startRetryTimeout = null;
    }
  };

  const markPollingStopped = () => {
    launched = false;
    launchPromise = null;
    getMedicationReminderRuntime().stop();
  };

  const scheduleStartRetry = () => {
    if (!configured || isStopping || launched || startRetryTimeout) {
      return;
    }

    startRetryTimeout = setTimeout(() => {
      startRetryTimeout = null;
      void start();
    }, TELEGRAM_START_RETRY_DELAY_MS);
    startRetryTimeout.unref?.();
  };

  const configureBotCommands = async (currentBot) => {
    try {
      await currentBot.telegram?.setMyCommands?.(
        TELEGRAM_BOT_COMMANDS_BY_LANGUAGE[TELEGRAM_LANGUAGE_FALLBACK]
      );
      await Promise.all(
        Object.entries(TELEGRAM_BOT_COMMANDS_BY_LANGUAGE).map(([language, commands]) =>
          currentBot.telegram?.setMyCommands?.(commands, {
            language_code: language,
          })
        )
      );
    } catch (error) {
      logger.warn?.("[telegram] set commands failed", {
        provider: "telegram",
        code: toSafeErrorCode(error),
        message: toSafeErrorMessage(error),
      });
    }
  };

  const handlePollingStarted = () => {
    launched = true;
    lastStartedAt = new Date().toISOString();
    lastStartError = null;
    getMedicationReminderRuntime().start();
    logger.info?.("[telegram] bot polling started", {
      provider: "telegram",
      botUsername,
    });
  };

  const start = async () => {
    if (!configured) {
      logger.info?.("[telegram] integration disabled");
      return { ok: true, skipped: true };
    }

    if (launched) {
      return { ok: true, skipped: true, polling: true };
    }

    if (launchPromise) {
      return { ok: true, skipped: true, starting: true };
    }

    isStopping = false;
    clearStartRetry();
    lastStartAttemptAt = new Date().toISOString();

    const currentBot = getBot();
    await configureBotCommands(currentBot);

    launchPromise = currentBot
      .launch({ dropPendingUpdates: false }, handlePollingStarted)
      .then(() => {
        if (!isStopping) {
          markPollingStopped();
          logger.warn?.("[telegram] bot polling stopped unexpectedly", {
            provider: "telegram",
            botUsername,
          });
          scheduleStartRetry();
        }
      })
      .catch((error) => {
        markPollingStopped();
        lastStartError = {
          code: toSafeErrorCode(error),
          message: toSafeErrorMessage(error),
        };
        logger.warn?.("[telegram] bot polling failed", {
          provider: "telegram",
          code: lastStartError.code,
          message: lastStartError.message,
        });
        scheduleStartRetry();
      });

    return { ok: true, skipped: false, starting: true };
  };

  const stop = (reason = "Smart Nutrition API shutdown") => {
    isStopping = true;
    clearStartRetry();
    getMedicationReminderRuntime().stop();

    if (bot && launched) {
      bot.stop(reason);
      launched = false;
    }
  };

  const getStatus = () => {
    const reminderRuntimeStatus = getMedicationReminderRuntime().getStatus();

    return {
      configured,
      provider: "telegram",
      botUsername: configured ? botUsername : null,
      polling: launched,
      starting: Boolean(launchPromise && !launched),
      retryScheduled: Boolean(startRetryTimeout),
      lastStartAttemptAt,
      lastStartedAt,
      lastStartError,
      connectTokenTtlMs: config?.telegramConnectTokenTtlMs ?? null,
      reminders: reminderRuntimeStatus,
    };
  };

  return {
    isConfigured: () => configured,
    getStatus,
    createConnectLink,
    getConnectionStatus,
    disconnectUser,
    sendTelegramMessage,
    start,
    stop,
  };
};
