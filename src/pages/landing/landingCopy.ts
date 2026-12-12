import type { Bot } from "lucide-react";

export type LandingLanguage = "uk" | "pl" | "en";
const AI_OVERVIEW_ANCHOR = "ai-overview";
const PL_COMMUNITY_LABEL = "Społeczność";

const AI_WELLNESS_ECOSYSTEM = "AI wellness ecosystem";

const AI_COMPANION_LABEL = "AI assistant";

const UK_AI_ASSISTANT_LABEL = "AI-помічник";

const PL_AI_ASSISTANT_LABEL = "AI asystent";

const CALORIE_STAT_VALUE = "1 420 / 2 050";

const WATER_STAT_VALUE = "1.5 / 2.2 l";

const PROTEIN_STAT_VALUE = "96 / 120 г";

const PROTEIN_STAT_VALUE_EN = "96 / 120 g";

const CALORIE_STAT_COLOR = "#0f766e";

const WATER_STAT_COLOR = "#0891b2";

const PROTEIN_STAT_COLOR = "#2563eb";

const AI_TIMELINE_LABEL = "AI Timeline";

const TASKS_TELEGRAM_LABEL = "Tasks + Telegram";

const FAMILY_WELLNESS_LABEL = "Family Wellness";

const LIVING_PROGRESS_LABEL = "Living Progress";

const UNIVERSAL_ASSISTANT_LABEL = "Universal Assistant";

export type CompanionCapabilitySlide = {
  title: string;
  body: string;
  tags: readonly string[];
  Icon: typeof Bot;
  tone: string;
  product?: string;
  contains?: string;
  benefit?: string;
};

export type NutritionInsight = {
  product: string;
  title: string;
  contains: string;
  benefit: string;
  note: string;
  tags: readonly string[];
  tone: string;
};

export type LandingAssistantTool = {
  title: string;
  body: string;
  product: string;
  contains: string;
  benefit: string;
  tags: readonly string[];
  tone: string;
};

export const landingCopy = {
  uk: {
    journey: {
      navigationAria: "Розділи Smart Nutrition",
      loginNote: "Для власного щоденника потрібен вхід. Обраний розділ відкриється після входу та налаштування профілю.",
      exampleLabel: "Приклад, не ваші дані",
      exampleNote: "Умовні порції та цілі. Власні записи й цілі з'являться у вашому щоденнику.",
      open: "Відкрити",
      foodAction: "Додати їжу",
      progressAction: "Переглянути прогрес",
      remindersTitle: "Нагадування у вашому ритмі",
      remindersBody: "Власний розклад води, їжі та інших справ. Telegram можна підключити в профілі.",
      remindersAction: "Мої нагадування",
      telegramAction: "Підключити Telegram",
      communityAction: "До спільноти",
      learningAction: "До навчання",
      recipesAction: "До рецептів",
      todayAction: "Мій день",
      learningBody: "Короткі матеріали про харчування, сон і звички без обіцянок швидкого лікування."
    },
    eyebrow: "AI wellness-простір",
    headline: {
      prefix: "Тут працює твій",
      accent: UK_AI_ASSISTANT_LABEL,
      suffix: "Smart Nutrition.",
    },
    heroTyping: [
      "Я вже збираю контекст дня.",
      "Підкажу наступну дію, коли вона справді потрібна.",
      "Працюю з їжею, водою, ліками, сім'єю і прогресом.",
    ],
    subtitle:
      "Ваш AI-помічник допомагає з їжею, водою, нагадуваннями й прогресом. Враховує ваші цілі та підказує наступний крок.",
    primary: "Почати безкоштовно",
    secondary: "Побачити помічника",
    telegramCta: "Підключити Telegram",
    proof: [UK_AI_ASSISTANT_LABEL, "на зміні", "пам'ять", "Telegram поруч"],
    sceneCards: [
      {
        title: "Помічник на зміні",
        body: "Вода, білок, таблетка і перша їжа вже зібрані в маршрут дня.",
      },
      {
        title: "AI помітив контекст",
        body: "Вчора важче було ввечері, тому сьогодні підказка прийде раніше.",
      },
      {
        title: "Один помічник у Telegram",
        body: "Той самий працівник приймає фото, задачі, воду, ліки і тиск.",
      },
    ],
    heroStats: [
      {
        label: "Калорії",
        value: CALORIE_STAT_VALUE,
        progress: 69,
        color: CALORIE_STAT_COLOR,
      },
      { label: "Вода", value: WATER_STAT_VALUE, progress: 68, color: WATER_STAT_COLOR },
      { label: "Білок", value: PROTEIN_STAT_VALUE, progress: 80, color: PROTEIN_STAT_COLOR },
    ],
    mascot: {
      name: UK_AI_ASSISTANT_LABEL,
      title: "AI-працівник уже поруч",
      body: "Я перевіряю їжу, воду, нагадування і прогрес, щоб наступна дія не була випадковою.",
    },
    quickActions: [
      "Фото їжі",
      "Штрихкод",
      "Повтор і шаблони",
      "Власна страва"
    ],
    featureRail: [
      {
        title: "Помічник",
        anchor: AI_OVERVIEW_ANCHOR
      },
      {
        title: "Їжа",
        anchor: "nutrition"
      },
      {
        title: "Прогрес і вода",
        anchor: "progress"
      },
      {
        title: "Нагадування",
        anchor: "reminders"
      },
      {
        title: "Спільнота",
        anchor: "community"
      },
      {
        title: "Можливості",
        anchor: "features"
      }
    ],
    nutritionInsightEyebrow: "AI розбирає продукти",
    nutritionInsightTitle: "Їжа як зрозуміла карта користі",
    nutritionInsightBody:
      "Помічник показує не суху назву продукту, а що в ньому важливого: нутрієнти, користь, контекст і м'яке попередження без діагнозів.",
    nutritionContainsLabel: "Містить",
    nutritionBenefitLabel: "Користь",
    nutritionNoteLabel: "Важливо",
    nutritionInsights: [
      {
        product: "Морська капуста",
        title: "Йод і мінерали",
        contains: "йод, магній, клітковина",
        benefit: "підтримка щитоподібної залози і мінерального балансу",
        note: "якщо є обмеження по йоду або щитоподібній залозі, краще узгодити з лікарем",
        tags: ["йод", "мінерали", "щитовидна"],
        tone: "#22d3ee",
      },
      {
        product: "Лосось",
        title: "Омега-3 для раціону",
        contains: "омега-3, білок, вітамін D",
        benefit: "підтримка серця, ситості і збалансованого меню",
        note: "під час вагітності важливо обирати безпечну термічну обробку",
        tags: ["омега-3", "білок", "D"],
        tone: "#38bdf8",
      },
      {
        product: "Гарбузове насіння",
        title: "Цинк і магній",
        contains: "цинк, магній, рослинні жири",
        benefit: "підтримка імунної системи, нервової системи і перекусу без цукру",
        note: "порція важлива: насіння калорійне, але корисне в малих кількостях",
        tags: ["цинк", "магній", "перекус"],
        tone: "#a3e635",
      },
      {
        product: "Шпинат",
        title: "Фолати і залізо",
        contains: "фолати, залізо, вітамін K",
        benefit: "допомагає збирати зелену частину тарілки і підтримувати різноманіття",
        note: "залізо з рослин краще поєднувати з продуктами з вітаміном C",
        tags: ["фолати", "залізо", "зелень"],
        tone: "#22c55e",
      },
      {
        product: "Грецький йогурт",
        title: "Білок і кальцій",
        contains: "білок, кальцій, пробіотичні культури",
        benefit: "ситість, підтримка кісток і зручна база для сніданку",
        note: "краще дивитися склад: без зайвого цукру і з нормальною жирністю під ціль",
        tags: ["білок", "кальцій", "сніданок"],
        tone: "#60a5fa",
      },
      {
        product: "Чечевиця",
        title: "Залізо і клітковина",
        contains: "рослинний білок, залізо, клітковина",
        benefit: "підтримка ситості, м'якої енергії і домашнього меню",
        note: "якщо шлунок реагує важко, починати з невеликої порції",
        tags: ["залізо", "клітковина", "білок"],
        tone: "#f59e0b",
      },
      {
        product: "Авокадо",
        title: "Корисні жири",
        contains: "мононенасичені жири, калій, клітковина",
        benefit: "м'яка ситість, підтримка раціону і стабільніший перекус",
        note: "це не магічний продукт, а корисна жирова частина тарілки",
        tags: ["жири", "калій", "ситість"],
        tone: "#84cc16",
      },
      {
        product: "Устриці і морепродукти",
        title: "Цинк для репродуктивного здоров'я",
        contains: "цинк, білок, селен, B12",
        benefit: "часто актуально для чоловічого раціону, імунної системи і нормального гормонального балансу",
        note: "це не лікування і не гарантія либідо; важливі безпечне походження, порція і загальний раціон",
        tags: ["чоловікам", "цинк", "B12"],
        tone: "#0ea5e9",
      },
      {
        product: "Горіхи і насіння",
        title: "Аргінін, магній і корисні жири",
        contains: "аргінін, магній, цинк, омега-жири",
        benefit: "підтримка судинного здоров'я, нервової системи і ситого перекусу без різкого цукру",
        note: "горіхи калорійні, тому помічник має показувати порцію, а не просто радити їсти більше",
        tags: ["аргінін", "магній", "порція"],
        tone: "#f97316",
      },
      {
        product: "Цільнозернові, цитрус і бобові",
        title: "Інозитол і фолати",
        contains: "інозитол, фолати, клітковина, вітамін C",
        benefit: "часто актуально для жіночого здоров'я, енергії, циклу і підготовки якісної тарілки",
        note: "планування вагітності, вагітність і добавки краще узгоджувати з лікарем",
        tags: ["жінкам", "фолати", "інозитол"],
        tone: "#ec4899",
      },
      {
        product: "Червоне м'ясо, печінка або сочевиця",
        title: "Залізо без сліпих порад",
        contains: "залізо, білок, B12 або рослинна клітковина",
        benefit: "допомагає пояснювати втому, аналізи і вибір продуктів у жіночому та сімейному контексті",
        note: "залізо в добавках не призначається автоматично; потрібні аналізи і рекомендація спеціаліста",
        tags: ["залізо", "аналізи", "безпека"],
        tone: "#ef4444",
      },
      {
        product: "Яйця",
        title: "Холін і повний білок",
        contains: "білок, холін, вітаміни групи B",
        benefit: "зручний продукт для сніданку, нервової системи і контролю голоду",
        note: "важлива нормальна термічна обробка, особливо для чутливих груп",
        tags: ["холін", "B-вітаміни", "сніданок"],
        tone: "#facc15",
      },
    ],
    ecosystemTitle: "Не калькулятор, а простір з помічником",
    ecosystemBody:
      "Smart Nutrition об'єднує харчування, мотивацію, аналітику, воду, прогрес і спільноту в один спокійний щоденний маршрут.",
    ecosystem: [
      {
        title: "AI-помічник",
        body: "Поставте запитання, розберіть день і визначте наступний крок."
      },
      {
        title: "Їжа без зайвих кроків",
        body: "Оберіть фото, штрихкод або власний запис і перевірте результат."
      },
      {
        title: "Прогрес без тиску",
        body: "Порівнюйте власні записи води, харчування та змін тіла."
      },
      {
        title: "Підтримка поруч",
        body: "Знаходьте спільноту, рецепти й матеріали для щоденних звичок."
      }
    ],
    foodTitle: "Додавання їжі має бути майже непомітним",
    foodBody:
      "Фото, штрихкод, повтор або власна страва. Перед збереженням ви перевіряєте порцію та склад.",
    foods: [
      { title: "Боул з куркою", kcal: "520 ккал", meta: "38 г білка" },
      { title: "Йогурт і ягоди", kcal: "210 ккал", meta: "16 г білка" },
      { title: "Вівсянка", kcal: "340 ккал", meta: "повтор вчора" },
    ],
    analyticsTitle: "Аналітика, яка говорить людською мовою",
    progressAdvice:
      "У вашому щоденнику прогрес залежить від збережених записів і власних цілей. Окремі цифри не є медичним висновком.",
    communityTitle: "Підтримка та обмін досвідом",
    communityItems: [
      "Спільнота",
      "Рецепти",
      "Навчання"
    ],
    mobileTitle: "Працює як мобільний веб-застосунок і PWA",
    mobileBody:
      "Користуйтеся на телефоні чи комп'ютері. Додавання на головний екран доступне у браузерах з підтримкою PWA.",
    learningTitle: "Корисно знати",
    learningTopics: ["сон", "стрес", "магній", "цукор", "ЖКТ", "вода"],
    sliderEyebrow: "Живий помічник",
    sliderTitle: "Один AI-працівник, багато реальних інструментів",
    sliderBody:
      "Це не вітрина з іконками. Кожен слайд показує, яку частину дня помічник бере в роботу: їжу, воду, ліки, тиск, сім'ю, Telegram, прогрес і безпечні пояснення.",
    sliderAriaLabel: "Можливості помічника Smart Nutrition",
    sliderPreviousLabel: "Попередня можливість помічника",
    sliderNextLabel: "Наступна можливість помічника",
    sliderShowLabel: (title: string) => `Показати ${title}`,
    assistantTools: [
      {
        title: "День як жива історія",
        body: "Сніданок, вода, прогулянка, ліки і підказки складаються в один маршрут, а не в розкидані екрани.",
        product: AI_TIMELINE_LABEL,
        contains: "їжа / вода / задачі / прогрес",
        benefit: "помічник бачить порядок дня і підказує наступну дію в потрібний момент",
        tags: ["історія дня", "контекст", "без хаосу"],
        tone: "#22d3ee",
      },
      {
        title: "Сканер їжі без загадок",
        body: "Фото, штрихкод, пошук, ручний запис. Ви перевіряєте результат.",
        product: "Їжа і продукти",
        contains: "фото / штрихкод / каталог / БЖВ",
        benefit: "користувач бачить що розпізнано, що треба перевірити і що реально збережено",
        tags: ["сканер", "склад", "порція"],
        tone: "#a3e635",
      },
      {
        title: "Нагадування як працівник проєкту",
        body: "Помічник може вести воду, таблетки, тиск, день народження, сімейні задачі і Telegram-повідомлення.",
        product: TASKS_TELEGRAM_LABEL,
        contains: "події / ліки / тиск / повтори",
        benefit: "нагадування в одному місці та в підключеному Telegram",
        tags: ["Telegram", "задачі", "пам'ять"],
        tone: "#facc15",
      },
      {
        title: "Сімейний режим",
        body: "Вагітність, партнер, після пологів, грудне вигодовування і baby mode живуть в одному акаунті.",
        product: FAMILY_WELLNESS_LABEL,
        contains: "тиждень + день / триместр / партнер",
        benefit: "партнер бачить дозволений контекст і допомагає без доступу до зайвого приватного",
        tags: ["сім'я", "вагітність", "партнер"],
        tone: "#ec4899",
      },
      {
        title: "Прогрес без сухої статистики",
        body: "Калорії, вода, білок, вага, заміри, тиск і звички збираються в зрозумілу картину.",
        product: LIVING_PROGRESS_LABEL,
        contains: "кольорові шкали / аналіз / висновок",
        benefit: "помічник пояснює що змінилось і що зробити далі, без моралі й залякування",
        tags: ["аналітика", "здоров'я", "пояснення"],
        tone: "#60a5fa",
      },
      {
        title: "AI-чат без шаблонної стелі",
        body: "Відповіді, план дня й уточнення, якщо даних бракує.",
        product: UNIVERSAL_ASSISTANT_LABEL,
        contains: "чат / план дня / нагадування / безпека",
        benefit: "повідомляє лише про підтверджене збереження",
        tags: ["AI", "інструменти", "чесність"],
        tone: "#8b5cf6",
      },
    ],
    finalTitle: "Ваш день. Ваш ритм.",
    finalBody:
      "Почніть із їжі, води або запитання помічнику. Завтра поверніться до своїх записів і наступного кроку.",
  },
  pl: {
    journey: {
      navigationAria: "Sekcje Smart Nutrition",
      loginNote: "Własny dziennik wymaga logowania. Wybrana sekcja otworzy się po zalogowaniu i ustawieniu profilu.",
      exampleLabel: "Przykład, nie Twoje dane",
      exampleNote: "Przykładowe porcje i cele. Własne wpisy i cele pojawią się w Twoim dzienniku.",
      open: "Otwórz",
      foodAction: "Dodaj jedzenie",
      progressAction: "Zobacz postępy",
      remindersTitle: "Przypomnienia w Twoim rytmie",
      remindersBody: "Własny plan wody, posiłków i innych spraw. Telegram połączysz w profilu.",
      remindersAction: "Moje przypomnienia",
      telegramAction: "Połącz Telegram",
      communityAction: PL_COMMUNITY_LABEL,
      learningAction: "Materiały",
      recipesAction: "Przepisy",
      todayAction: "Mój dzień",
      learningBody: "Krótkie materiały o jedzeniu, śnie i nawykach bez obietnic szybkiego leczenia."
    },
    eyebrow: "AI wellness-przestrzeń",
    headline: {
      prefix: "Tu pracuje Twój",
      accent: PL_AI_ASSISTANT_LABEL,
      suffix: "Smart Nutrition.",
    },
    heroTyping: [
      "Już zbieram kontekst dnia.",
      "Podpowiem następną akcję, gdy naprawdę będzie potrzebna.",
      "Pracuję z jedzeniem, wodą, lekami, rodziną i progresem.",
    ],
    subtitle:
      "Twój asystent AI pomaga z jedzeniem, wodą, przypomnieniami i postępami. Uwzględnia Twoje cele i podpowiada kolejny krok.",
    primary: "Zacznij za darmo",
    secondary: "Zobacz asystenta",
    telegramCta: "Połącz Telegram",
    proof: [PL_AI_ASSISTANT_LABEL, "na zmianie", "pamięć", "Telegram obok"],
    sceneCards: [
      {
        title: "Asystent na zmianie",
        body: "Woda, białko, tabletka i pierwszy posiłek są już w rytmie dnia.",
      },
      {
        title: "AI zauważył kontekst",
        body: "Wczoraj trudniej było wieczorem, więc dziś podpowiedź przyjdzie wcześniej.",
      },
      {
        title: "Jeden asystent w Telegramie",
        body: "Ten sam pracownik przyjmuje zdjęcia, zadania, wodę, leki i ciśnienie.",
      },
    ],
    heroStats: [
      {
        label: "Kalorie",
        value: CALORIE_STAT_VALUE,
        progress: 69,
        color: CALORIE_STAT_COLOR,
      },
      { label: "Woda", value: WATER_STAT_VALUE, progress: 68, color: WATER_STAT_COLOR },
      { label: "Białko", value: PROTEIN_STAT_VALUE_EN, progress: 80, color: PROTEIN_STAT_COLOR },
    ],
    mascot: {
      name: PL_AI_ASSISTANT_LABEL,
      title: "AI pracownik jest już obok",
      body: "Sprawdzam jedzenie, wodę, przypomnienia i progres, aby kolejna akcja nie była przypadkowa.",
    },
    quickActions: [
      "Zdjęcie jedzenia",
      "Kod kreskowy",
      "Powtórki i szablony",
      "Własna potrawa"
    ],
    featureRail: [
      {
        title: "Asystent",
        anchor: AI_OVERVIEW_ANCHOR
      },
      {
        title: "Jedzenie",
        anchor: "nutrition"
      },
      {
        title: "Postępy i woda",
        anchor: "progress"
      },
      {
        title: "Przypomnienia",
        anchor: "reminders"
      },
      {
        title: PL_COMMUNITY_LABEL,
        anchor: "community"
      },
      {
        title: "Możliwości",
        anchor: "features"
      }
    ],
    nutritionInsightEyebrow: "AI rozumie produkty",
    nutritionInsightTitle: "Jedzenie jako czytelna mapa korzyści",
    nutritionInsightBody:
      "Asystent pokazuje nie tylko nazwę produktu, ale składniki odżywcze, korzyść, kontekst i spokojną uwagę bezpieczeństwa bez diagnoz.",
    nutritionContainsLabel: "Zawiera",
    nutritionBenefitLabel: "Korzyść",
    nutritionNoteLabel: "Ważne",
    nutritionInsights: [
      {
        product: "Wodorosty morskie",
        title: "Jod i minerały",
        contains: "jod, magnez, błonnik",
        benefit: "wsparcie tarczycy i równowagi mineralnej",
        note: "przy ograniczeniach jodu lub chorobach tarczycy warto skonsultować porcję z lekarzem",
        tags: ["jod", "minerały", "tarczyca"],
        tone: "#22d3ee",
      },
      {
        product: "Łosoś",
        title: "Omega-3 w diecie",
        contains: "omega-3, białko, witamina D",
        benefit: "wsparcie serca, sytości i zbilansowanego menu",
        note: "w ciąży ważna jest bezpieczna obróbka termiczna",
        tags: ["omega-3", "białko", "D"],
        tone: "#38bdf8",
      },
      {
        product: "Pestki dyni",
        title: "Cynk i magnez",
        contains: "cynk, magnez, tłuszcze roślinne",
        benefit: "wsparcie odporności, układu nerwowego i przekąski bez cukru",
        note: "porcja ma znaczenie: pestki są kaloryczne, ale wartościowe w małej ilości",
        tags: ["cynk", "magnez", "przekąska"],
        tone: "#a3e635",
      },
      {
        product: "Szpinak",
        title: "Foliany i żelazo",
        contains: "foliany, żelazo, witamina K",
        benefit: "pomaga budować zieloną część talerza i różnorodność",
        note: "żelazo roślinne lepiej łączyć z produktami z witaminą C",
        tags: ["foliany", "żelazo", "zieleń"],
        tone: "#22c55e",
      },
      {
        product: "Jogurt grecki",
        title: "Białko i wapń",
        contains: "białko, wapń, kultury bakterii",
        benefit: "sytość, wsparcie kości i wygodna baza śniadania",
        note: "warto sprawdzić skład: mniej cukru i tłuszcz dopasowany do celu",
        tags: ["białko", "wapń", "śniadanie"],
        tone: "#60a5fa",
      },
      {
        product: "Soczewica",
        title: "Żelazo i błonnik",
        contains: "białko roślinne, żelazo, błonnik",
        benefit: "wsparcie sytości, energii i domowego menu",
        note: "przy wrażliwym brzuchu zacznij od mniejszej porcji",
        tags: ["żelazo", "błonnik", "białko"],
        tone: "#f59e0b",
      },
      {
        product: "Awokado",
        title: "Dobre tłuszcze",
        contains: "tłuszcze jednonienasycone, potas, błonnik",
        benefit: "łagodna sytość, wsparcie diety i stabilniejsza przekąska",
        note: "to nie magiczny produkt, tylko dobra tłuszczowa część talerza",
        tags: ["tłuszcze", "potas", "sytość"],
        tone: "#84cc16",
      },
      {
        product: "Ostrygi i owoce morza",
        title: "Cynk dla zdrowia reprodukcyjnego",
        contains: "cynk, białko, selen, B12",
        benefit: "często ważne w męskiej diecie, odporności i prawidłowej równowadze hormonalnej",
        note: "to nie leczenie ani gwarancja libido; liczy się bezpieczne źródło, porcja i cała dieta",
        tags: ["dla mężczyzn", "cynk", "B12"],
        tone: "#0ea5e9",
      },
      {
        product: "Orzechy i nasiona",
        title: "Arginina, magnez i dobre tłuszcze",
        contains: "arginina, magnez, cynk, tłuszcze omega",
        benefit: "wsparcie naczyń, układu nerwowego i sytej przekąski bez skoku cukru",
        note: "orzechy są kaloryczne, więc asystent powinien pokazać porcję, a nie tylko radzić jeść więcej",
        tags: ["arginina", "magnez", "porcja"],
        tone: "#f97316",
      },
      {
        product: "Pełne ziarna, cytrusy i strączki",
        title: "Inozytol i foliany",
        contains: "inozytol, foliany, błonnik, witamina C",
        benefit: "często ważne dla zdrowia kobiet, energii, cyklu i budowania dobrej jakości talerza",
        note: "planowanie ciąży, ciąża i suplementy najlepiej uzgodnić z lekarzem",
        tags: ["dla kobiet", "foliany", "inozytol"],
        tone: "#ec4899",
      },
      {
        product: "Czerwone mięso, wątróbka albo soczewica",
        title: "Żelazo bez ślepych porad",
        contains: "żelazo, białko, B12 albo roślinny błonnik",
        benefit: "pomaga wyjaśniać zmęczenie, badania i wybór produktów w kontekście kobiet i rodziny",
        note: "żelaza w suplementach nie dobiera się automatycznie; potrzebne są badania i zalecenie specjalisty",
        tags: ["żelazo", "badania", "bezpieczeństwo"],
        tone: "#ef4444",
      },
      {
        product: "Jajka",
        title: "Cholina i pełne białko",
        contains: "białko, cholina, witaminy z grupy B",
        benefit: "wygodny produkt śniadaniowy dla sytości i układu nerwowego",
        note: "ważna jest dobra obróbka termiczna, szczególnie dla grup wrażliwych",
        tags: ["cholina", "witaminy B", "śniadanie"],
        tone: "#facc15",
      },
    ],
    ecosystemTitle: "Nie kalkulator, tylko przestrzeń z asystentem",
    ecosystemBody:
      "Smart Nutrition łączy żywienie, motywację, analitykę, wodę, progres i społeczność w jeden spokojny codzienny rytm.",
    ecosystem: [
      {
        title: "AI asystent",
        body: "Zadaj pytanie, omów dzień i wybierz następny krok."
      },
      {
        title: "Jedzenie bez zbędnych kroków",
        body: "Wybierz zdjęcie, kod lub własny wpis i sprawdź wynik."
      },
      {
        title: "Postępy bez presji",
        body: "Porównuj własne wpisy wody, jedzenia i zmian ciała."
      },
      {
        title: "Wsparcie pod ręką",
        body: "Znajdź społeczność, przepisy i materiały o codziennych nawykach."
      }
    ],
    foodTitle: "Dodawanie jedzenia ma być prawie niewidoczne",
    foodBody:
      "Zdjęcie, kod, powtórzenie lub własna potrawa. Przed zapisem sprawdzasz porcję i skład.",
    foods: [
      { title: "Bowl z kurczakiem", kcal: "520 kcal", meta: "38 g białka" },
      { title: "Jogurt i owoce", kcal: "210 kcal", meta: "16 g białka" },
      { title: "Owsianka", kcal: "340 kcal", meta: "powtórka wczoraj" },
    ],
    analyticsTitle: "Analityka, która mówi po ludzku",
    progressAdvice:
      "W Twoim dzienniku postępy wynikają z zapisanych wpisów i własnych celów. Same liczby nie są oceną medyczną.",
    communityTitle: "Wsparcie i wymiana doświadczeń",
    communityItems: [
      PL_COMMUNITY_LABEL,
      "Przepisy",
      "Materiały"
    ],
    mobileTitle: "Działa jako mobilna aplikacja webowa i PWA",
    mobileBody:
      "Korzystaj na telefonie lub komputerze. Dodanie do ekranu głównego jest dostępne w przeglądarkach obsługujących PWA.",
    learningTitle: "Warto wiedzieć",
    learningTopics: ["sen", "stres", "magnez", "cukier", "jelita", "woda"],
    sliderEyebrow: "Żywy asystent",
    sliderTitle: "Jeden pracownik AI, wiele prawdziwych narzędzi",
    sliderBody:
      "To nie pokaz ikon. Każdy slajd pokazuje, którą część dnia asystent realnie bierze w pracę: jedzenie, wodę, leki, ciśnienie, rodzinę, Telegram, progres i bezpieczne wyjaśnienia.",
    sliderAriaLabel: "Możliwości asystenta Smart Nutrition",
    sliderPreviousLabel: "Poprzednia możliwość asystenta",
    sliderNextLabel: "Następna możliwość asystenta",
    sliderShowLabel: (title: string) => `Pokaż ${title}`,
    assistantTools: [
      {
        title: "Dzień jako żywa historia",
        body: "Śniadanie, woda, spacer, leki i sugestie układają się w jeden rytm, a nie porozrzucane ekrany.",
        product: AI_TIMELINE_LABEL,
        contains: "jedzenie / woda / zadania / progres",
        benefit: "asystent zna kolejność dnia i podpowiada następną akcję we właściwym momencie",
        tags: ["historia dnia", "kontekst", "bez chaosu"],
        tone: "#22d3ee",
      },
      {
        title: "Skaner jedzenia bez zgadywania",
        body: "Zdjęcie, kod, wyszukiwanie, wpis. Sprawdzasz wynik.",
        product: "Jedzenie i produkty",
        contains: "zdjęcie / kod / katalog / makro",
        benefit: "użytkownik widzi co rozpoznano, co trzeba sprawdzić i co naprawdę zapisano",
        tags: ["skaner", "skład", "porcja"],
        tone: "#a3e635",
      },
      {
        title: "Przypomnienia jak pracownik produktu",
        body: "Asystent obsługuje wodę, tabletki, ciśnienie, urodziny, rodzinne zadania i Telegram.",
        product: TASKS_TELEGRAM_LABEL,
        contains: "wydarzenia / leki / ciśnienie / powtórki",
        benefit: "przypomnienia także w połączonym Telegramie",
        tags: ["Telegram", "zadania", "pamięć"],
        tone: "#facc15",
      },
      {
        title: "Tryb rodzinny",
        body: "Ciąża, partner, po porodzie, karmienie piersią i baby mode działają w jednym koncie.",
        product: FAMILY_WELLNESS_LABEL,
        contains: "tydzień + dzień / trymestr / partner",
        benefit: "partner widzi dozwolony kontekst i pomaga bez dostępu do nadmiaru prywatnych danych",
        tags: ["rodzina", "ciąża", "partner"],
        tone: "#ec4899",
      },
      {
        title: "Progres bez suchych statystyk",
        body: "Kalorie, woda, białko, waga, pomiary, ciśnienie i nawyki tworzą czytelny obraz.",
        product: LIVING_PROGRESS_LABEL,
        contains: "kolorowe skale / analiza / wniosek",
        benefit: "asystent tłumaczy co się zmieniło i co zrobić dalej, bez oceniania i straszenia",
        tags: ["analityka", "zdrowie", "wyjaśnienie"],
        tone: "#60a5fa",
      },
      {
        title: "AI chat bez szablonowego sufitu",
        body: "Odpowiedzi, plan dnia i pytania, gdy brakuje danych.",
        product: UNIVERSAL_ASSISTANT_LABEL,
        contains: "chat / plan dnia / przypomnienia / bezpieczeństwo",
        benefit: "informuje tylko o potwierdzonym zapisie",
        tags: ["AI", "narzędzia", "uczciwość"],
        tone: "#8b5cf6",
      },
    ],
    finalTitle: "Twój dzień. Twoje tempo.",
    finalBody:
      "Zacznij od posiłku, wody lub pytania do asystenta. Jutro wróć do swoich wpisów i następnego kroku.",
  },
  en: {
    journey: {
      navigationAria: "Smart Nutrition sections",
      loginNote: "Your diary requires sign-in. Your selection opens after sign-in and profile setup.",
      exampleLabel: "Example, not your data",
      exampleNote: "Illustrative portions and targets. Your own entries and targets appear in your diary.",
      open: "Open",
      foodAction: "Add food",
      progressAction: "View progress",
      remindersTitle: "Reminders at your pace",
      remindersBody: "Your own schedule for water, meals, and other tasks. Connect Telegram in your profile.",
      remindersAction: "My reminders",
      telegramAction: "Connect Telegram",
      communityAction: "Open community",
      learningAction: "Explore learning",
      recipesAction: "Explore recipes",
      todayAction: "My day",
      learningBody: "Short reads on food, sleep, and habits without promises of quick cures."
    },
    eyebrow: AI_WELLNESS_ECOSYSTEM,
    headline: {
      prefix: "Your",
      accent: "AI worker",
      suffix: "is already on duty.",
    },
    heroTyping: [
      "I am already reading the day context.",
      "I suggest the next action when it actually matters.",
      "I work with food, water, medication, family, and progress.",
    ],
    subtitle:
      "Your AI assistant helps with food, water, reminders, and progress. It takes your goals into account and suggests the next step.",
    primary: "Start free",
    secondary: "Meet the assistant",
    telegramCta: "Connect Telegram",
    proof: [AI_COMPANION_LABEL, "on duty", "memory", "Telegram nearby"],
    sceneCards: [
      {
        title: "Assistant on duty",
        body: "Water, protein, medication, and the first meal are already organized into the day route.",
      },
      {
        title: "AI noticed context",
        body: "Yesterday slipped in the evening, so today the nudge arrives earlier.",
      },
      {
        title: "One assistant in Telegram",
        body: "The same worker handles photos, tasks, water, medication, and blood pressure.",
      },
    ],
    heroStats: [
      {
        label: "Calories",
        value: CALORIE_STAT_VALUE,
        progress: 69,
        color: CALORIE_STAT_COLOR,
      },
      { label: "Water", value: WATER_STAT_VALUE, progress: 68, color: WATER_STAT_COLOR },
      { label: "Protein", value: PROTEIN_STAT_VALUE_EN, progress: 80, color: PROTEIN_STAT_COLOR },
    ],
    mascot: {
      name: AI_COMPANION_LABEL,
      title: "AI worker is already here",
      body: "I am checking food, water, reminders, and progress so the next action is not random.",
    },
    quickActions: [
      "Meal photo",
      "Barcode",
      "Repeats & templates",
      "Your own dish"
    ],
    featureRail: [
      {
        title: "Assistant",
        anchor: AI_OVERVIEW_ANCHOR
      },
      {
        title: "Food",
        anchor: "nutrition"
      },
      {
        title: "Progress & water",
        anchor: "progress"
      },
      {
        title: "Reminders",
        anchor: "reminders"
      },
      {
        title: "Community",
        anchor: "community"
      },
      {
        title: "Features",
        anchor: "features"
      }
    ],
    nutritionInsightEyebrow: "AI understands food",
    nutritionInsightTitle: "Food as a clear map of benefits",
    nutritionInsightBody:
      "The assistant shows more than a product name: nutrients, likely benefit, context, and a calm safety note without diagnosis.",
    nutritionContainsLabel: "Contains",
    nutritionBenefitLabel: "Benefit",
    nutritionNoteLabel: "Important",
    nutritionInsights: [
      {
        product: "Seaweed",
        title: "Iodine and minerals",
        contains: "iodine, magnesium, fiber",
        benefit: "supports thyroid nutrition and mineral balance",
        note: "if iodine or thyroid limits apply, confirm serving size with a clinician",
        tags: ["iodine", "minerals", "thyroid"],
        tone: "#22d3ee",
      },
      {
        product: "Salmon",
        title: "Omega-3 in the menu",
        contains: "omega-3, protein, vitamin D",
        benefit: "supports heart-focused meals, satiety, and balanced planning",
        note: "during pregnancy, safe cooking and fish choices matter",
        tags: ["omega-3", "protein", "D"],
        tone: "#38bdf8",
      },
      {
        product: "Pumpkin seeds",
        title: "Zinc and magnesium",
        contains: "zinc, magnesium, plant fats",
        benefit: "supports immune nutrition, nerves, and a low-sugar snack",
        note: "portion matters: seeds are calorie-dense but useful in small amounts",
        tags: ["zinc", "magnesium", "snack"],
        tone: "#a3e635",
      },
      {
        product: "Spinach",
        title: "Folate and iron",
        contains: "folate, iron, vitamin K",
        benefit: "helps build a greener plate and more varied meals",
        note: "plant iron pairs better with foods rich in vitamin C",
        tags: ["folate", "iron", "greens"],
        tone: "#22c55e",
      },
      {
        product: "Greek yogurt",
        title: "Protein and calcium",
        contains: "protein, calcium, live cultures",
        benefit: "satiety, bone-supporting nutrition, and an easy breakfast base",
        note: "check sugar content and choose fat level by your goal",
        tags: ["protein", "calcium", "breakfast"],
        tone: "#60a5fa",
      },
      {
        product: "Lentils",
        title: "Iron and fiber",
        contains: "plant protein, iron, fiber",
        benefit: "supports satiety, steady meals, and home cooking",
        note: "if digestion is sensitive, start with a smaller portion",
        tags: ["iron", "fiber", "protein"],
        tone: "#f59e0b",
      },
      {
        product: "Avocado",
        title: "Useful fats",
        contains: "monounsaturated fats, potassium, fiber",
        benefit: "gentle satiety and a more stable snack",
        note: "it is not magic, just a useful fat component on the plate",
        tags: ["fats", "potassium", "satiety"],
        tone: "#84cc16",
      },
      {
        product: "Oysters and seafood",
        title: "Zinc for reproductive nutrition",
        contains: "zinc, protein, selenium, B12",
        benefit: "often relevant for men's nutrition, immune support, and normal hormonal balance",
        note: "this is not treatment or a libido guarantee; safe sourcing, serving size, and the whole diet matter",
        tags: ["men", "zinc", "B12"],
        tone: "#0ea5e9",
      },
      {
        product: "Nuts and seeds",
        title: "Arginine, magnesium, and useful fats",
        contains: "arginine, magnesium, zinc, omega fats",
        benefit: "supports vascular nutrition, the nervous system, and a filling lower-sugar snack",
        note: "nuts are calorie-dense, so the assistant should show portions instead of simply saying eat more",
        tags: ["arginine", "magnesium", "portion"],
        tone: "#f97316",
      },
      {
        product: "Whole grains, citrus, and legumes",
        title: "Inositol and folate",
        contains: "inositol, folate, fiber, vitamin C",
        benefit: "often relevant for women's health, energy, cycle context, and building a quality plate",
        note: "pregnancy planning, pregnancy, and supplements should be discussed with a clinician",
        tags: ["women", "folate", "inositol"],
        tone: "#ec4899",
      },
      {
        product: "Red meat, liver, or lentils",
        title: "Iron without blind advice",
        contains: "iron, protein, B12 or plant fiber",
        benefit: "helps explain fatigue, lab-work context, and food choices in women's and family wellness",
        note: "iron supplements are not automatic; labs and clinician guidance matter",
        tags: ["iron", "labs", "safety"],
        tone: "#ef4444",
      },
      {
        product: "Eggs",
        title: "Choline and complete protein",
        contains: "protein, choline, B vitamins",
        benefit: "a simple breakfast food for satiety and nervous-system nutrition",
        note: "proper cooking matters, especially for sensitive groups",
        tags: ["choline", "B vitamins", "breakfast"],
        tone: "#facc15",
      },
    ],
    ecosystemTitle: "Not a calculator, an assistant platform",
    ecosystemBody:
      "Smart Nutrition connects nutrition, gamification, analytics, hydration, progress, and community into one calm daily flow.",
    ecosystem: [
      {
        title: "AI assistant",
        body: "Ask a question, reflect on your day, and choose a next step."
      },
      {
        title: "Food without extra steps",
        body: "Choose a photo, barcode, or your own entry, then review the result."
      },
      {
        title: "Progress without pressure",
        body: "Compare your own water, food, and body progress entries."
      },
      {
        title: "Support nearby",
        body: "Find community, recipes, and learning for everyday habits."
      }
    ],
    foodTitle: "Adding food should feel almost invisible",
    foodBody:
      "Photo, barcode, repeat, or your own dish. Review the portion and ingredients before saving.",
    foods: [
      { title: "Chicken bowl", kcal: "520 kcal", meta: "38 g protein" },
      { title: "Yogurt and berries", kcal: "210 kcal", meta: "16 g protein" },
      { title: "Oats", kcal: "340 kcal", meta: "repeat yesterday" },
    ],
    analyticsTitle: "Analytics that speaks like a human",
    progressAdvice:
      "Your diary reflects saved entries and your own targets. Numbers alone are not a medical assessment.",
    communityTitle: "Support and shared experience",
    communityItems: [
      "Community",
      "Recipes",
      "Learning"
    ],
    mobileTitle: "Works as a responsive web app and PWA",
    mobileBody:
      "Use it on your phone or computer. Add it to your home screen in browsers that support PWA.",
    learningTitle: "Worth knowing",
    learningTopics: ["sleep", "stress", "magnesium", "sugar", "gut", "water"],
    sliderEyebrow: "Living assistant",
    sliderTitle: "One AI worker, many real tools",
    sliderBody:
      "This is not an icon showcase. Every slide shows which part of the day the assistant can actually work on: food, water, medication, pressure, family, Telegram, progress, and safe explanations.",
    sliderAriaLabel: "Smart Nutrition assistant capabilities",
    sliderPreviousLabel: "Previous assistant capability",
    sliderNextLabel: "Next assistant capability",
    sliderShowLabel: (title: string) => `Show ${title}`,
    assistantTools: [
      {
        title: "The day as a living story",
        body: "Breakfast, water, walking, medication, and suggestions become one route instead of scattered screens.",
        product: AI_TIMELINE_LABEL,
        contains: "food / water / tasks / progress",
        benefit: "the assistant understands day order and suggests the next action at the right moment",
        tags: ["day story", "context", "no chaos"],
        tone: "#22d3ee",
      },
      {
        title: "Food scanner without guessing",
        body: "Photo, barcode, search, or manual entry. You review the result.",
        product: "Food and products",
        contains: "photo / barcode / catalog / macros",
        benefit: "the user sees what was detected, what needs review, and what was truly saved",
        tags: ["scanner", "ingredients", "portion"],
        tone: "#a3e635",
      },
      {
        title: "Reminders like a project worker",
        body: "The assistant can handle water, medication, blood pressure, birthdays, family tasks, and Telegram.",
        product: TASKS_TELEGRAM_LABEL,
        contains: "events / medication / pressure / repeats",
        benefit: "reminders in one place and in Telegram after you connect it",
        tags: ["Telegram", "tasks", "memory"],
        tone: "#facc15",
      },
      {
        title: "Family mode",
        body: "Pregnancy, partner, postpartum, breastfeeding, and baby mode live inside one account.",
        product: FAMILY_WELLNESS_LABEL,
        contains: "week + day / trimester / partner",
        benefit: "the partner sees permitted context and helps without overexposing private data",
        tags: ["family", "pregnancy", "partner"],
        tone: "#ec4899",
      },
      {
        title: "Progress without dry stats",
        body: "Calories, water, protein, weight, measurements, pressure, and habits form one readable picture.",
        product: LIVING_PROGRESS_LABEL,
        contains: "color scales / analysis / conclusion",
        benefit: "the assistant explains what changed and what to do next without judgement or fear",
        tags: ["analytics", "health", "explanation"],
        tone: "#60a5fa",
      },
      {
        title: "AI chat without a template ceiling",
        body: "Answers, day plans, and questions about missing information.",
        product: UNIVERSAL_ASSISTANT_LABEL,
        contains: "chat / day plan / reminders / safety",
        benefit: "only reports a save after confirmation",
        tags: ["AI", "tools", "honesty"],
        tone: "#8b5cf6",
      },
    ],
    finalTitle: "Your day. Your pace.",
    finalBody:
      "Start with a meal, water, or a question for your assistant. Come back tomorrow to your entries and your next step.",
  },
} as const;

export type LandingCopy = (typeof landingCopy)[LandingLanguage];

export const getLandingCopy = (language: LandingLanguage): LandingCopy => {
  switch (language) {
    case "uk":
      return landingCopy.uk;
    case "pl":
      return landingCopy.pl;
    case "en":
      return landingCopy.en;
  }
};
