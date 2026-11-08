import { useEffect, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { useSelector } from "react-redux";
import ReactMarkdown from "react-markdown";
import { useSwipeable } from "react-swipeable";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";
import {
  Box,
  Chip,
  Button,
  Stack,
  Tab,
  Tabs,
  Typography,
} from "@mui/material";
import { useLanguage } from "../../shared/language";
import type { RootState } from "../../app/store";
import { trackRuntimeEvent } from "@integration/runtime/analyticsEvent";
import { buildAssistantPersonalizationPlan } from "@core/assistant/personalizationPlan";
import type { AssistantDietFriction } from "@domain/profile/types";
import type { AppLanguage } from "../../shared/types/i18n";

const WATER_TOPIC_KEY = "water";
const STRESS_TOPIC_KEY = "stress";
const WEIGHT_LOSS_TOPIC_KEY = "weight-loss";

const learningCopy = {
  uk: {
    title: "Корисно знати",
    subtitle:
      "Короткі wellness-картки, міні-статті, інфографіка і AI пояснення без довгих лекцій.",
    aiLabel: "Практична порада",
    personalFocus: "Персональна тема",
    infographic: "Інфографіка",
    readTime: "2 хв",
    topics: [
      {
        key: "sleep",
        title: "Сон",
        insight: "Недосип підсилює голод і тягу до швидких вуглеводів.",
        ai: "Почніть з одного стабільного часу підйому. Так тілу легше вирівняти апетит.",
        tags: ["режим", "відновлення"],
      },
      {
        key: "cortisol",
        title: "Кортизол",
        insight: "Хронічний стрес може маскувати прогрес через затримку води.",
        ai: "Якщо вага стрибнула за ніч, спочатку перевірте сон, сіль і стрес, а не урізайте їжу.",
        tags: ["стрес", "вага"],
      },
      {
        key: "stress",
        title: "Стрес",
        insight: "Стрес часто б'є не по мотивації, а по автоматичних харчових рішеннях.",
        ai: "Заздалегідь збережіть один простий прийом їжі, який легко повторити в складний день.",
        tags: ["звички", "план"],
      },
      {
        key: "magnesium",
        title: "Магній",
        insight: "Магній пов'язаний з м'язовим тонусом, сном і нервовою системою.",
        ai: "Додавайте продукти з магнієм поступово: крупи, бобові, насіння або зелень.",
        tags: ["мікроелементи", "сон"],
      },
      {
        key: "sugar",
        title: "Цукор",
        insight: "Цукор легше контролювати, коли в прийомі їжі є білок і клітковина.",
        ai: "Не забороняйте солодке різко. Спершу додайте ситну основу до дня.",
        tags: ["апетит", "баланс"],
      },
      {
        key: "gut",
        title: "ЖКТ",
        insight: "Регулярність, вода і клітковина часто важливіші за складні правила.",
        ai: "Збільшуйте клітковину повільно, щоб травлення встигало адаптуватися.",
        tags: ["клітковина", "вода"],
      },
      {
        key: "hormones",
        title: "Гормони",
        insight: "Вага може змінюватися через цикл, сон, стрес і сіль.",
        ai: "Дивіться на тренд за 2-4 тижні, а не на одну цифру зранку.",
        tags: ["тренд", "аналіз"],
      },
      {
        key: "vitamins",
        title: "Вітаміни",
        insight: "Різноманітність у тарілці допомагає закрити мікронутрієнти без хаосу.",
        ai: "Оберіть правило кольорів: два різні овочі або фрукти щодня.",
        tags: ["мікро", "тарілка"],
      },
      {
        key: "water",
        title: "Вода",
        insight: "Спрага іноді відчувається як втома або зайвий голод.",
        ai: "Поставте перший стакан поруч з ранковою рутиною, а не покладайтеся на пам'ять.",
        tags: ["гідратація", "енергія"],
      },
      {
        key: WEIGHT_LOSS_TOPIC_KEY,
        title: "Похудення",
        insight: "Стійкий дефіцит краще працює, коли білок, сон і вода не провалюються.",
        ai: "Якщо стало важко, не зменшуйте план одразу. Перевірте ситість і темп.",
        tags: ["дефіцит", "білок"],
      },
    ],
  },
  pl: {
    title: "Warto wiedzieć",
    subtitle:
      "Krótkie karty wellness, mini artykuły, infografiki i wyjaśnienia AI bez długich wykładów.",
    aiLabel: "Praktyczna wskazówka",
    personalFocus: "Temat osobisty",
    infographic: "Infografika",
    readTime: "2 min",
    topics: [
      {
        key: "sleep",
        title: "Sen",
        insight: "Niedobór snu wzmacnia głód i ochotę na szybkie węglowodany.",
        ai: "Zacznij od jednej stałej godziny pobudki. Ciału łatwiej wtedy regulować apetyt.",
        tags: ["rytm", "regeneracja"],
      },
      {
        key: "cortisol",
        title: "Kortyzol",
        insight: "Przewlekły stres może maskować progres przez zatrzymanie wody.",
        ai: "Jeśli waga skoczyła przez noc, sprawdź sen, sól i stres zanim obetniesz jedzenie.",
        tags: ["stres", "waga"],
      },
      {
        key: "stress",
        title: "Stres",
        insight: "Stres często uderza nie w motywację, tylko w automatyczne decyzje żywieniowe.",
        ai: "Zapisz wcześniej jeden prosty posiłek, który da się powtórzyć w trudny dzień.",
        tags: ["nawyki", "plan"],
      },
      {
        key: "magnesium",
        title: "Magnez",
        insight: "Magnez łączy się z napięciem mięśni, snem i układem nerwowym.",
        ai: "Dodawaj źródła magnezu stopniowo: kasze, strączki, nasiona albo zieleninę.",
        tags: ["mikro", "sen"],
      },
      {
        key: "sugar",
        title: "Cukier",
        insight: "Cukier łatwiej kontrolować, gdy w posiłku jest białko i błonnik.",
        ai: "Nie zakazuj słodyczy nagle. Najpierw dodaj sycącą bazę dnia.",
        tags: ["apetyt", "balans"],
      },
      {
        key: "gut",
        title: "Jelita",
        insight: "Regularność, woda i błonnik często znaczą więcej niż skomplikowane reguły.",
        ai: "Zwiększaj błonnik powoli, żeby trawienie zdążyło się dostosować.",
        tags: ["błonnik", "woda"],
      },
      {
        key: "hormones",
        title: "Hormony",
        insight: "Waga może się zmieniać przez cykl, sen, stres i sól.",
        ai: "Patrz na trend z 2-4 tygodni, nie na jedną poranną liczbę.",
        tags: ["trend", "analiza"],
      },
      {
        key: "vitamins",
        title: "Witaminy",
        insight: "Różnorodność na talerzu pomaga domknąć mikroelementy bez chaosu.",
        ai: "Użyj reguły kolorów: dwa różne warzywa albo owoce dziennie.",
        tags: ["mikro", "talerz"],
      },
      {
        key: "water",
        title: "Woda",
        insight: "Pragnienie bywa odczuwane jak zmęczenie albo dodatkowy głód.",
        ai: "Połącz pierwszą szklankę z poranną rutyną zamiast liczyć na pamięć.",
        tags: ["nawodnienie", "energia"],
      },
      {
        key: WEIGHT_LOSS_TOPIC_KEY,
        title: "Odchudzanie",
        insight: "Stały deficyt działa lepiej, gdy białko, sen i woda nie spadają.",
        ai: "Gdy robi się trudno, nie tnij planu od razu. Sprawdź sytość i tempo.",
        tags: ["deficyt", "białko"],
      },
    ],
  },
  en: {
    title: "Useful to Know",
    subtitle:
      "Short wellness cards, mini articles, infographics, and AI explanations without long lectures.",
    aiLabel: "Practical note",
    personalFocus: "Personal topic",
    infographic: "Infographic",
    readTime: "2 min",
    topics: [
      {
        key: "sleep",
        title: "Sleep",
        insight: "Lack of sleep increases hunger and cravings for quick carbs.",
        ai: "Start with one stable wake-up time. It helps the body regulate appetite more easily.",
        tags: ["rhythm", "recovery"],
      },
      {
        key: "cortisol",
        title: "Cortisol",
        insight: "Chronic stress can hide progress through water retention.",
        ai: "If weight jumps overnight, check sleep, salt, and stress before cutting food.",
        tags: ["stress", "weight"],
      },
      {
        key: "stress",
        title: "Stress",
        insight: "Stress often affects automatic food choices more than motivation.",
        ai: "Save one simple meal in advance that is easy to repeat on a hard day.",
        tags: ["habits", "plan"],
      },
      {
        key: "magnesium",
        title: "Magnesium",
        insight: "Magnesium is linked to muscle tone, sleep, and the nervous system.",
        ai: "Add magnesium sources gradually: grains, legumes, seeds, or greens.",
        tags: ["micros", "sleep"],
      },
      {
        key: "sugar",
        title: "Sugar",
        insight: "Sugar is easier to manage when meals include protein and fiber.",
        ai: "Do not ban sweets abruptly. First add a more filling base to the day.",
        tags: ["appetite", "balance"],
      },
      {
        key: "gut",
        title: "Gut",
        insight: "Regularity, water, and fiber often matter more than complex rules.",
        ai: "Increase fiber slowly so digestion has time to adapt.",
        tags: ["fiber", "water"],
      },
      {
        key: "hormones",
        title: "Hormones",
        insight: "Weight can change because of cycle, sleep, stress, and salt.",
        ai: "Look at a 2-4 week trend, not one morning number.",
        tags: ["trend", "analysis"],
      },
      {
        key: "vitamins",
        title: "Vitamins",
        insight: "Plate variety helps cover micronutrients without chaos.",
        ai: "Use a color rule: two different vegetables or fruits every day.",
        tags: ["micros", "plate"],
      },
      {
        key: "water",
        title: "Water",
        insight: "Thirst can sometimes feel like fatigue or extra hunger.",
        ai: "Attach the first glass to your morning routine instead of relying on memory.",
        tags: ["hydration", "energy"],
      },
      {
        key: WEIGHT_LOSS_TOPIC_KEY,
        title: "Weight loss",
        insight: "A steady deficit works better when protein, sleep, and water do not collapse.",
        ai: "If it gets hard, do not shrink the plan immediately. Check satiety and pace first.",
        tags: ["deficit", "protein"],
      },
    ],
  },
} as const;

type LearningCopy = (typeof learningCopy)[keyof typeof learningCopy];
type LearningTopic = LearningCopy["topics"][number];

const getLearningCopy = (language: AppLanguage): LearningCopy => {
  switch (language) {
    case "uk":
      return learningCopy.uk;
    case "pl":
      return learningCopy.pl;
    case "en":
    default:
      return learningCopy.en;
  }
};

const topicByFriction: Record<AssistantDietFriction, string> = {
  unknown: WATER_TOPIC_KEY,
  emotional_eating: STRESS_TOPIC_KEY,
  chaotic_schedule: WATER_TOPIC_KEY,
  evening_snacking: "sleep",
  low_energy: WATER_TOPIC_KEY,
  social_pressure: STRESS_TOPIC_KEY,
};

const getTopicKeyByFriction = (friction: AssistantDietFriction): string => {
  switch (friction) {
    case "emotional_eating":
      return topicByFriction.emotional_eating;
    case "chaotic_schedule":
      return topicByFriction.chaotic_schedule;
    case "evening_snacking":
      return topicByFriction.evening_snacking;
    case "low_energy":
      return topicByFriction.low_energy;
    case "social_pressure":
      return topicByFriction.social_pressure;
    case "unknown":
    default:
      return topicByFriction.unknown;
  }
};

const getTopicByIndex = (
  topics: readonly LearningTopic[],
  index: number
): LearningTopic =>
  topics.find((_, topicPosition) => topicPosition === index) ??
  topics.find((_, topicPosition) => topicPosition === 0)!;

export const LearningHubCard = () => {
  const assistant = useSelector((state: RootState) => state.profile.assistant);
  const { appLanguage } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const copy = getLearningCopy(appLanguage);
  const friction = assistant.onboarding.mainFriction !== "unknown" ? assistant.onboarding.mainFriction : assistant.onboarding.mainFrictions.find((value) => value !== "unknown") ?? "unknown";
  const recommendedTopicKey = getTopicKeyByFriction(friction);
  const requestedKey = searchParams.get("topic") ?? recommendedTopicKey;
  const topicIndex = Math.max(copy.topics.findIndex((topic) => topic.key === requestedKey), 0);
  const activeTopic = getTopicByIndex(copy.topics, topicIndex);
  const personalization = buildAssistantPersonalizationPlan(assistant.onboarding, appLanguage);
  const setTopicIndex = (index: number) => {
    const topic = getTopicByIndex(copy.topics, index);
    setSearchParams((current) => {
      const next = new URLSearchParams(current); next.set("section", "learning"); next.set("topic", topic.key); return next;
    });
  };
  useEffect(() => { trackRuntimeEvent("learning_topic_opened", { feature: "learning" }); }, [activeTopic.key]);
  const articleMarkdown = useMemo(() => [activeTopic.insight, "", `**${copy.aiLabel}:** ${activeTopic.ai}`].join("\n"),
    [activeTopic.ai, activeTopic.insight, copy.aiLabel]);
  const swipeHandlers = useSwipeable({
    onSwipedLeft: () => setTopicIndex(Math.min(topicIndex + 1, copy.topics.length - 1)),
    onSwipedRight: () => setTopicIndex(Math.max(topicIndex - 1, 0)),
    trackMouse: true,
  });
  const kind = activeTopic.key === "water" ? "water"
    : ["sleep", "stress", "cortisol"].includes(activeTopic.key) ? "assistant"
      : activeTopic.key === WEIGHT_LOSS_TOPIC_KEY || activeTopic.key === "hormones" ? "progress" : "food";
  const href = kind === "water" ? "/progress?section=water" : kind === "assistant" ? "/coach?section=chat"
    : kind === "progress" ? "/progress?section=trends" : "/meals?section=add&mode=search";
  const actionCopy = {
    uk: { water: "Відкрити воду", food: "Обрати продукт", assistant: "Обговорити з помічником", progress: "Переглянути свої записи" },
    pl: { water: "Otwórz wodę", food: "Wybierz produkt", assistant: "Porozmawiaj z asystentem", progress: "Sprawdź swoje wpisy" },
    en: { water: "Open water tracker", food: "Choose a food", assistant: "Discuss with your assistant", progress: "Review your records" },
  }[appLanguage === "en" || appLanguage === "pl" ? appLanguage : "uk"];
  const actionLabel = Object.entries(actionCopy).find(([key]) => key === kind)?.[1] ?? actionCopy.food;

  return <Box {...swipeHandlers} data-learning-action-path="true">
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1} flexWrap="wrap">
        <Typography component="h2" variant="h6" fontWeight={800}>{copy.title}</Typography>
        <Chip label={copy.readTime} size="small" variant="outlined" />
      </Stack>
      <Tabs value={topicIndex} onChange={(_, value: number) => setTopicIndex(value)} variant="scrollable" allowScrollButtonsMobile>
        {copy.topics.map((topic, index) => <Tab key={topic.key} value={index} label={topic.title} />)}
      </Tabs>
      <Stack spacing={1.5} sx={{ maxWidth: 760 }}>
        <Typography component="h3" variant="h6" fontWeight={700}>{activeTopic.title}</Typography>
        <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} components={{
          p: ({ children }) => <Typography color="text.secondary" sx={{ mb: 1, lineHeight: 1.65 }}>{children}</Typography>,
          strong: ({ children }) => <Typography component="span" fontWeight={700}>{children}</Typography>,
        }}>{articleMarkdown}</ReactMarkdown>
        <Typography variant="body2" color="text.secondary">{personalization.actionHint}</Typography>
        <Button component={Link} to={href} variant="contained" endIcon={<ArrowUpRight size={17} />}
          sx={{ alignSelf: "flex-start", maxWidth: "100%", whiteSpace: "normal" }}
          onClick={() => trackRuntimeEvent("learning_action_selected", { actionId: kind, surface: "learning" })}>{actionLabel}</Button>
      </Stack>
    </Stack>
  </Box>;
};
