# Smart Nutrition: Master Audit And Phase 1 Proposal

Дата отчёта: 2026-11-16. Измерения и проверки выполнены 2026-11-15; при продолжении 2026-11-16 HEAD и исходные незакоммиченные изменения перепроверены.

**Статус: только аудит. Phase 1 НЕ реализован и требует утверждения.** Код продукта, конфигурация, ключи, рабочая БД, commits, push и deploy в этом пакете не изменялись.

## Краткий Вердикт

Текущий master нельзя принять как готовый продукт по присланному blueprint. При этом это не пустая оболочка: еда, вода, задачи, память, поддержка и межаккаунтная доставка сообщений имеют настоящие серверные пути, часть которых проверена на изолированной SQLite.

Подтверждённых P0 в выполненном наборе проверок не обнаружено. Это не доказательство отсутствия P0 во внешних интеграциях или production. Есть воспроизводимые P1: потеря незавершённой анкеты после F5, рекомендации добавок без сохранённого плана их приёма, несогласованная навигация, проблемы доступности и чрезмерно сложные настройки. Зелёные автоматические проверки эти дефекты не исключают.

Главная проблема не сводится к одной длинной странице. Одновременно существуют компактные workspaces и старые презентационные панели, функции повторяются в нескольких местах, а размеры tablet иногда дают более длинный интерфейс, чем mobile. Требуется связанная информационная архитектура, не глобальная замена работающих модулей.

## База И Границы

- Проверенный commit master: `a0d53c1f495d845e39a7b2bd9f9487f7a5e78253`, сообщение `Smart Nutrition`.
- Точный committed snapshot: `D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1`. Исходники снимка не редактировались. Его `node_modules` использует установленные зависимости рабочей копии; отдельный `npm ci` не выполнялся.
- Адреса использованного изолированного прогона: `http://127.0.0.1:5219` / `http://127.0.0.1:4419`. Только отдельная QA SQLite, синтетические пользователи A/B/C/D. C имеет роль ADMIN, B имеет синтетический контекст беременности. Это не реальные owner/admin аккаунты. На момент завершения 2026-11-16 health endpoint уже недоступен; активный preview не обещается, это не production outage finding.
- Почта, Telegram, внешние AI providers и внешние food lookups отключены. Community V2 включён специально в QA. Это не подтверждение production feature-flag rollout.
- Прежние локальные изменения landing accessibility, llms.txt и карандаша имени находятся вне этого commit. Их не откатывали и не засчитывали как возможности master. Предыдущие 1713 тестов рабочей копии не являются результатом проверки master.
- Реальный production owner/admin аккаунт не открывали, имя реального пользователя не меняли. Секреты и пароли в отчёт не включены.

Применены проверки project chief/brain, production-auditor, AI, nutrition и mobile контрактов. Новые продуктовые системы и зависимости не создавались. Project memory в read-only `.codex` не переписывалась.

## Артефакты И Метод

1. [Route Ledger: 55 строк, 26 полей](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/docs/MASTER_BLUEPRINT_ROUTES_2026-11-16.csv) содержит PAGE, ROUTE, FILES, COMPONENTS, PURPOSE, CURRENT USER FLOW, три responsive state, WHAT WORKS/PARTLY/MISSING, DEAD/FAKE CONTROLS, дубли, утечки технического текста, localization/a11y/responsive/scroll, priority, files to change, группы секций и предложенный паттерн.
2. [Viewport Matrix](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/docs/MASTER_BLUEPRINT_VIEWPORTS_2026-11-16.csv): 522 сохранённых измерения для 68 route/view keys после удаления пустых/явно промежуточных кадров и объединения повторов. Это НЕ 522 успешных функциональных теста.
3. [Raw Browser Evidence](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-browser.json): 604 исходных наблюдения, текст, геометрия, controls, позднее nested scroll и выбранные tabs.
4. [Source Control Inventory](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-controls.json): 141 non-test TSX файл, 649 мест объявления controls/forms. Шаблон `.map()` может создавать много экземпляров. Указанные handlers не означают runtime PASS.
5. [Page/Route Source Inventory](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-source-inventory.json), [Local API Evidence](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-api.json), [Alias Proof](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-aliases.json), [Console Evidence](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-console.json).

CSV содержит абсолютные пути предполагаемых файлов работы. Source-ссылки ниже ведут в снимок master, чтобы незакоммиченные строки рабочей копии не исказили доказательства. `FILES TO CHANGE` означает предложение, НЕ выполненное изменение.

Размеры: 320x740, 375x812, 390x844, 430x932, 768x1024, 1024x768, 1280x800, 1440x900, 1920x1080. Landing, основные authenticated страницы, pregnant/admin baseline и UK/PL static entries проходили девять размеров; многие вложенные состояния и все 13 шагов анкеты проходили 390/768/1440. Не каждое сочетание state/language/theme проверено на всех девяти размерах.

Среда браузера: локальный in-app browser с Chromium-compatible UA на Windows. Это CSS viewport emulation, не Android/iPhone/iPad. Firefox, Safari, реальные клавиатуры телефонов, safe-area устройства, Telegram WebView и установленная PWA не приняты. Light/dark проверялись выборочно, включая цвета AI Timeline в обеих темах, не как полная theme certification.

`MEASUREMENT_METHOD` разделяет первичный DOM sweep и поздний stable sweep после исчезновения skeleton и стабилизации геометрии. Начальные размеры lazy-модулей не использовались как доказательство их полной загрузки; recipe/water/body и настройки перемерялись. Размер документа не включает скрытую длину внутреннего scrolling container. Логические группы секций подсчитаны вручную по назначению, не как число всех вложенных Paper/div.

### Реальная Карта Маршрутов

В `src/App.tsx` 30 route declarations, включая `/onboarding/*`, aliases и wildcard. В OnboardingPage 13 именованных шагов плюс index/fallback redirects. Отдельно существуют 11 static HTML entry pages.

| Группа | Реальные адреса |
| --- | --- |
| Public SPA | `/`, `/language`, `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/partner-invite` |
| User SPA | `/dashboard`, `/meals`, `/recipes`, `/coach`, `/assistant/shop`, `/women-health`, `/reminders`, `/progress`, `/community`, `/profile` |
| Role-gated | `/admin` |
| Onboarding | `/onboarding/welcome`, `choice`, `assistant`, `name`, `age`, `gender`, `women-health`, `height`, `goal`, `weight`, `friction`, `motivation`, `finish` |
| Aliases, проверены браузером | `/food` -> `/meals`; `/companion-shop` -> `/assistant/shop`; `/home` -> `/dashboard`; `/meal-builder` -> `/meals`; `/scanner` -> `/meals?mode=barcode`; `/photo-meal` -> `/meals?mode=photo`; `/water` -> `/progress?section=water`; `/ai`, `/assistant` -> `/coach` |
| Unknown | `*` -> NotFound либо onboarding guard для незавершённой анкеты |
| Static languages | `/uk.html`, `/pl.html`, `/en.html`, `/ru.html` |
| Static topics | `/ai-nutrition-companion.html`, `/meal-planner.html`, `/barcode-scanner.html`, `/photo-meal-recognition.html`, `/hydration-tracker.html`, `/family-wellness.html`, `/telegram-nutrition-assistant.html` |

Вложенные рабочие представления: Meals day/add/scan/saved/history/templates/recommendations; Recipes library/saved/recipes/fridge/recommendations; Coach companion/chat/progress/memory/settings; Progress weight/water/body/trends; Community community/learning плюс dialogs/people/requests; Profile data/goal/assistant/motivation/security и контекстные women/TG entry points; Admin tabs зависят от разрешений. Query/hash views не являются новыми route components. `women-health:male` в evidence является меткой контекста, не настоящим URL.

## P1: Подтверждённые Проблемы

### F1. Незавершённый Onboarding Теряется После F5

Repro дважды: новый синтетический пользователь D, `/onboarding/name`, ввести `QA Draft Must Survive`, дождаться отображения, F5. Поле вернулось к `Preview New`. Ранее также потерялось имя после Next -> F5 -> возврата на name. После окончательного Finish сохранённые frictions/style, напротив, пережили повторный вход.

Root cause: [OnboardingPage:231](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/pages/OnboardingPage.tsx:231) вызывает `writePreAuthOnboardingDraft`; [onboardingDraft:387](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/features/onboarding/model/onboardingDraft.ts:387) использует общий helper. [clientPersistence:130](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/shared/lib/clientPersistence.ts:130) сохраняет этот ключ только в memoryStore: он не durable preference. При перезагрузке память очищается.

Impact: пользователь повторяет анкету, в том числе причины срывов и стиль поддержки. Архитектурно это несовпадение ожидания resume с существующей privacy policy, а не отказ подтверждённого backend save.

Safest fix proposal: отдельный согласованный пакет continuity через существующий owner-scoped профиль/onboarding contract, без установки `completedAt` до Finish. Pre-auth sensitive draft требует отдельного privacy решения. НЕ добавлять медицинские/личные ответы в localStorage whitelist как быстрый обход.

Required tests: unfinished step -> F5/reopen/relogin; два аккаунта не получают чужой draft; Finish backend failure не отмечает completed; сохранённые multi-select arrays доходят до AI; logout/account switch не переносит draft.

Evidence: [JSON Repro](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-draft-repro.json), [До F5](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-onboarding-before-f5.jpg), [После F5](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-onboarding-after-f5.jpg).

### F2. Добавки Предлагаются Без Сохранённого Плана

Пустому профилю A, без сохранённого плана приёма, security tab показал magnesium/vitamin D/omega-3/zinc, `висока впевненість` и кнопки создания medication reminders. Это наблюдение UI/кода, не оценка клинической эффективности добавок.

Root cause: [supplementRecommendationModel:175](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/features/profile/supplementRecommendationModel.ts:175) возвращает общий массив; high confidence для magnesium зависит от вечернего времени. [SupplementRecommendationCard:297](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/features/profile/SupplementRecommendationCard.tsx:297) не проверяет существование принятого пользователем плана и имеет настоящее создание напоминания. Disclaimer сам по себе не меняет предлагаемые действия.

Impact: интерфейс может восприниматься как персонально обоснованный совет начать приём. Это нарушает требование отделять wellness routine от назначений и не показывать необоснованную уверенность.

Safest fix proposal: отдельный safety пакет. Показывать расписание только для уже заданного пользователем/специалистом плана; для отсутствующего плана образовательный контекст без команды начать приём и без clinical-confidence badge. Не придумывать новую медицинскую логику внутри shell Phase 1.

Required tests: empty context, существующий план, pregnancy/no clinician plan, medication context, language switch, отказ backend при reminder create. Клиническая валидация рекомендаций в этом аудите не выполнялась.

### F3. Навигация Меняет Смысл По Ширине

[appNavigation:33](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/app/navigation/appNavigation.ts:33): desktop `Помічник` -> `/coach`, mobile -> `/coach?section=chat`. [AiCompanionPage:693](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/pages/AiCompanionPage.tsx:693) открывает companion overview без query. Поэтому пользователь получает то презентационный центр, то рабочий чат. Это конкретное объяснение ощущения старого/другого помощника; не доказательство отдельного hardcoded runtime для admin.

В desktop registry нет `/reminders`. При xl bottom More исчезает, а основной header не даёт аналогичного прямого Organizer entry. На 1280/1440 продолжает работать нижняя mobile nav, потому что [AppLayout:381](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/app/layouts/AppLayout.tsx:381) включает desktop nav только с xl. Отдельного tablet shell blueprint нет. Во время onboarding app nav ведёт к страницам, которые guard возвращает в анкету.

Safest fix: один nav registry, одинаковая assistant destination, доступный Organizer, явные mobile/tablet/desktop режимы. Не создавать новые страницы вместо существующих модулей. Tests: role/women-context gates, active state для nested routes, alias/back, размеры и onboarding shell.

### F4. Светлая Тема И Hardcoded Accent Text

Для одного AI Timeline label измерены `rgb(34,211,238)` / `#22d3ee`, 15px, на белой поверхности. Расчёт контраста: **1.81:1**, ниже 4.5:1 для обычного текста. Вторичные экземпляры AI Timeline имеют другие цвета, поэтому нельзя считать все совпадения одной проблемой.

Source: [LandingPage:3342](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/pages/LandingPage.tsx:3342), [CSS Evidence](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-landing-colors.json). [AIMasterBlueprintPanel:226](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/shared/ui/AIMasterBlueprintPanel.tsx:226) также жёстко задаёт этот cyan eyebrow вне theme tokens. Все его фоны и все подписи не получили численной сертификации.

Safest fix: семантические text-on-surface/accent text tokens для light/dark; декоративный cyan оставить декоративным. Не делать весь secondary text белым. В рабочей копии уже есть отдельные landing accessibility изменения, их надо учитывать, а не переписать повторно.

### F5. Touch Budget И Безымянный Toggle

Landing dots в master: **10x10**, active **30x10**. [LandingPage:3457](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/pages/LandingPage.tsx:3457) сохраняет `Show ...` даже в UK/PL. Tab и Enter действительно переключали слайд, `aria-current=true` и видимый 2px outline наблюдались.

[SectionTabs:103](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/shared/ui/SectionTabs.tsx:103): workspace minHeight 44, остальные mobile tabs 34; [AppThemeProvider:195](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/shared/theme/AppThemeProvider.tsx:195): MuiButton minHeight 40. Это несоответствие требованию проекта 44px, не утверждение, что каждый control 40px автоматически нарушает WCAG AA.

[AIMasterBlueprintPanel:248](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/shared/ui/AIMasterBlueprintPanel.tsx:248): toggle 38x38, только aria-expanded/controls и aria-hidden ChevronDown, без accessible name. В native tree встречался безымянный collapsed button. Name/support-note в onboarding также требуют полноценной label-проверки.

Safest fix: 44px hit area для интерактивных shared controls, маленький glyph внутри, локализованный label, сохранённые current/expanded/controls и focus. Не растягивать неинтерактивные chips до размера кнопок.

### F6. Настройки Перегружены, Admin Встроен В User Profile

Общие summary, Telegram entry + Telegram card и support стоят перед выбранным содержимым профиля. Progress/body UI повторяет `/progress`. Security объединяет notifications, supplements, organizer entry, account actions; для admin добавляет CloudSync и целый AdminCenter.

Source: [ProfilePage:1070](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/pages/ProfilePage.tsx:1070), [ProfilePage:1434](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/pages/ProfilePage.tsx:1434). Mobile `details` при ширине <600 закрыты, tablet показывает всё. Поэтому короткий mobile screenshot не доказывает компактность страницы на tablet.

Safest fix: AdminCenter только `/admin`; диагностика только в admin presentation context с прежними role gates. User settings оставить действиями пользователя. Перестановка остальных profile секций и удаление дублей прогресса относятся к отдельной page phase, не к переписыванию persistence.

## P2: Дополнительные Находки

| ID | Доказательство / impact | Минимальный путь, не реализован |
| --- | --- | --- |
| F7 | [CompanionShopCard:720](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/features/profile/CompanionShopCard.tsx:720): skins/name/voice/personality/greeting/motion/themes выглядят как меню, но это Box без handlers. Внутренний каталог 5797px в окне 456px. | Убрать ложную affordance либо вести к существующим settings. Не объявлять TTS реализованным. Один понятный mobile scroll, filters/See all. |
| F8 | [SupplementRecommendationCard:298](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/features/profile/SupplementRecommendationCard.tsx:298): `recommendationLanguage='uk'`. PL sidebar/form и украинские рекомендации на одном экране; starter recipe names/descriptions также встречаются по-украински. | Использовать текущий language contract и локализованные domain данные. Не переводить технические enum произвольными строками. |
| F9 | Landing backend/fallback copy; shop cloud-sync/второй помощник copy; support UUID; register requestId; общий Cloud OK. | Перевести результат действия на пользовательский язык; полные diagnostics оставить admin/support context, не удалять server correlation. См. ledger ниже. |
| F10 | [MealBuilderPage:802](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/pages/MealBuilderPage.tsx:802): templates содержит Yesterday/TemplateVault/CatalogContribution/FridgeRecipePlanner/RecipeSection. `/recipes` повторяет library/saved/fridge. | Templates должны оставаться шаблонами; прямые переходы к уже существующим recipe/fridge views, без второй food logic. |
| F11 | [sqlite:3063](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/server/storage/sqlite.mjs:3063), mongo:2327, postgres:1384: `photoAnalysesTotal:0`. UI admin показывает как статистику; это не фактический подсчёт. `/admin` также не имеет h1. | Реальный aggregate или явно unavailable; отдельная метрика, не выдуманный ноль. H1 через page shell без дублирования h2. |
| F12 | App route fallback = Pacman spinner. В dev sweep 27 console warnings (selectors и disabled Tooltip); отдельно server получил ResizeObserver window-error на chat при 320px. Видимого crash не доказано. | Единые loading/error/empty state patterns; выяснить observer resize отдельно. Не писать «console errors отсутствуют» по одному пустому console snapshot. |
| F13 | master `/llms.txt`: 200 text/plain, H1 есть, Markdown links = 0. SEO audit всё равно PASS19. | Уже есть незакоммиченный локальный fix; не засчитывать в master. Не добавлять несуществующие WebMCP/ai-catalog. |
| F14 | [FoodCommandCenter:430](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/features/meal/FoodCommandCenter.tsx:430): выбор продукта вызывает rememberRecent; его catch показывает «не удалось сохранить еду», хотя приём пищи ещё не добавляли. Потом 100g реально сохранились. | Разделить ошибки recent preference и meal transaction. Техническая причина сбоя конкретного recent request не установлена; это не доказательство отказа product-intake. |

Дополнительно: `html/body min-width:320px` при viewport 320 и обычном Windows scrollbar 15px даёт clientWidth305 и clipped overflow15 на scrollable SPA. Source [index.css:14](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/index.css:14). При 375+ документного overflow в измеренных состояниях не было. Это воспроизведение для данного desktop scrollbar, не утверждение про каждый телефон.

## Scroll Ledger

Ниже selected stable measurements либо явно обозначенный baseline; страницы не объявляются длинными по одному имени route. Состояния с пустыми данными не доказывают масштабируемость больших списков.

| Страница / состояние | 390x844 | Tablet / desktop | Группы и причина | Предлагаемый паттерн / убрать |
| --- | --- | --- | --- | --- |
| Today default | 844px / 1.0 | 1 viewport | 4 компактные группы | Сохранить, не добавлять витрину модулей |
| Meals day baseline | 1007px / 1.19 | ~1.2 при 1440 | Diary + micronutrients | Сохранить; не лечить длину, которой нет |
| Meals templates | около 2489px / 2.95 | См. matrix | >=5 несвязанных tools + presentation panel | Template list; recipe/fridge -> существующие views |
| Recipes library baseline | 1080px / 1.28 | 1091px / 1.21 при 1440 | Selector/tabs + library groups | Уточнить recipe vs product purpose |
| Coach overview baseline | 1827px / 2.16 | 3649px / 4.75 при 1024x768 | >=6 групп, повторные metrics/tools | Chat как primary entry; tools по запросу |
| Coach chat baseline | 1007px / 1.19 | ~1.1 при 1440 | Workspace/composer; история имеет собственную область | Проверить настоящий mobile keyboard, не делать hero |
| Progress water | 2139px / 2.53 | 2261px / 2.21 при 768 | Summary, controls, reminder settings, analytics, history | Settings/history Accordion, история See all |
| Progress body | 1889px / 2.24 | 2087px / 2.04 при 768 | Weekly report, measurements, photos | Summary + details, не повторять внутри Profile |
| User Profile security | закрыто 1297px / 1.54 | 4217px / 4.12 при 768; 3472px / 3.86 при 1440 | >=8 групп с общими profile блоками | Settings first, individual details; TG/support entry |
| User Profile motivation | закрыто 1297px / 1.54 | 4011px / 3.92 при 768 | Personalization + motivation + Premium под общими блоками | Только настройки/summary; глубокие детали по запросу |
| Admin Profile security | закрыто 1217px / 1.44 | 5361px / 5.24 при 768; 4598px / 5.11 при 1440 (UK) | >=10 групп, встроенная админка | Удалить embedded AdminCenter, ссылка на `/admin` |
| Shop | 1879px / 2.23 document | Inner catalog 5797px при clientHeight456 на mobile | 6 групп + 40 карточек во втором scroll | Filter + bounded preview/See all; убрать faux menu |
| Pregnant women view | 2678px / 3.17 | 2646px / 3.45 при 1024x768 | До 9 логических групп; partner CTA после secondary data | Summary + pregnancy/symptoms/partner tabs; playful data Accordion |
| Onboarding assistant | 2253px / 2.67 | 1389px / 1.36 при 768 | Выбор образа заметно крупнее прочих шагов | Выбранный образ + компактный selector, detail on demand |
| Admin users, 6 QA записей | 3245px / 3.84 | 1886px / 2.10 при 1440 | Повторные user cards | Master/detail и pagination UX; большой production набор не принят |
| Reminders empty | 844px / 1.0 | 1 viewport | Create + empty state | Не скрывать полезный ввод; reports вторичны после заполнения |

Для каждой прочей страницы краткий scroll verdict и первичные группы указаны в route CSV. Не предлагается заменить всё каруселями: формы и основной chat должны оставаться прямыми рабочими поверхностями.

## User / Admin Leak Ledger

| Current location | Почему неверно / граница | Remove / rephrase / move | Target |
| --- | --- | --- | --- |
| Landing hero/features, UK/PL/EN | backend-contracts/fallback объясняют реализацию вместо пользы | Rephrase: что проверено, что сохранено, следующий шаг | Техническую схему оставить документации/admin diagnostics |
| Coach overview/chat description | «один worker через backend» и несколько belts создают видимость управления системой | Rephrase и убрать повторения в отдельной assistant phase | `/coach?section=chat`, operational часть `/admin` |
| Coach settings models/providers | Для USER список уже role-gated; утечка USER не подтверждена | Сохранить gate; перенести operational presentation из user settings | `/admin`, с теми же правами, не расширять роли |
| Profile CloudSync/AccountData operational bits | USER уже не видит служебные панели; admin видит их внутри личных настроек | Move presentation; exports/revoke/delete самого пользователя сохранить | `/admin` diagnostics; собственные account actions оставить в Profile |
| Header Cloud OK | Полезна информация о сохранении, не техническая «хмара OK» | Human status: сохранено/ожидает/не сохранено на основе настоящего sync state | User shell; детали admin |
| Support list/thread `#support-UUID` | Внутренний identifier перегружает user UI | Убрать raw identifier из обычной подачи; не менять API identity | Admin support metadata |
| Registration delivery error `request:<id>` | Correlation полезна поддержке, но это сырой debug формат в primary recovery | Human recovery/дополнительные diagnostic details; не терять server correlation | Admin/support logs; не придумывать номер тикета |
| Shop/entry cloud-sync/второй помощник | Мета-описание устройства проекта | Rephrase как результат выбора и сохранения | User shop; архитектурные пояснения в docs |
| Admin photo total 0 | Фиктивная техническая метрика, даже если видна только admin | Real aggregate или unavailable | Admin stats, отдельный backend пакет |

Не обнаружены выведенные API keys в исследованных пользовательских экранах. Это не secret scan всех deployment assets. Обычный USER получил 403 на admin/users. Роли HELPER/NUTRITIONIST/MODERATOR имеют намеренный доступ к части Admin Center; этот контракт нельзя заменить проверкой только ADMIN без отдельного решения. Support имеет более строгие permissions.

## Функции И Реальные Связи

| Область | Найденный путь | Verified by | Оставшаяся граница |
| --- | --- | --- | --- |
| Auth/profile | authRemote -> auth/state controllers -> services/storage -> canonical snapshot -> sessionSnapshot | UI login, F5/reopen/relogin; profile PUT и новый login | Production owner, all 2FA/recovery combinations не приняты |
| Onboarding | Finish -> runProfileAndUserSave -> canonical user/profile -> completedAt | Два frictions + direct style сохранились после Finish/new login | До Finish draft теряется: F1 |
| Food | Dashboard add -> FoodCommandCenter -> product-intake -> diary/meal state | 100g oats, 389kcal; F5/relogin UI и /meals/today | Camera, vision, неизвестный barcode, recipe add не отдельный browser PASS |
| Water/AI action | UI water action и `/api/ai` -> existing deterministic agent/tools -> storage receipt | UI250 + agent250 =500ml, mode agent-action, /water/today и UI restore | Это не live LLM generation test |
| Tasks | ReminderManagementCard -> reminders API -> reminderService/storage -> общий delivery scheduler | UI tomorrow10:00; F5; new-login list | Реальную Telegram доставку и все reminder actions не исполняли |
| Support | SupportCard/Dialog -> support API -> supportService/repository -> role-gated AdminSupport | Create, idempotency request, admin reply, user reply, new-login listing | Полный browser form/reply chain и все status/read states вручную не пройдены |
| Memory | AssistantMemoryPanel -> /assistant/memory -> DB repository with revision -> AI canonical profile context | PATCH200, stale revision409, preserved memory and profile goal after login UI | Все забывание/concurrency provider DB варианты не повторяли вручную; покрытие tests не равно native DB acceptance |
| Community | CommunityHub -> public profile/search/mutual request -> connections/messages storage | A/B search, accept, send, recipient read настоящим вторым аккаунтом API | Two-browser full UI chat, moderation/block/report и production flag не приняты |
| Partner | WomenHealthOverview/PartnerInvite -> partnerService -> sanitized shared projection | Invite201, accept200, projection keys owner/pregnancy/timeline/baby | Email/QR entry, full registration handoff и revoke UI не приняты |
| Analytics | Canonical meal/water/profile selectors + BodyWeeklyReport, WeeklyInsights, MonthlyAnalytics | Views rendered; source/test builders используют onboarding personalization | Не проверены все даты/большие истории/пограничные вычисления вручную |
| Education | LearningHub -> friction-selected topic -> personalization plan -> real destination CTA | A с emotional_eating получил Stress; CTA имеет существующий route | Это образовательный контент, не online model training |

### Персонализация Не Только В Анкете

[assistantProfileContext](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/server/services/ai/assistantProfileContext.mjs:25) берёт сохранённый профиль и нормализованные onboarding goal/frictions/support styles. Клиентская memory не принимается как источник истины (`memory: undefined`). Изменённая canonical goal появилась в /assistant/memory profileContext и UI после нового входа.

`buildAssistantPersonalizationPlan` подключён к Home intelligence, SmartRecommendations, LearningHub, BodyWeeklyReport и CompanionProgress. [HabitReminderAgent:424](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-a0d53c1/src/widgets/HabitReminderAgent.tsx:424) использует personalization.notificationBody. Telegram строит контекст из snapshot и вызывает существующий aiService. Это source/test evidence интеграции, не доказательство реальной доставки уведомления в этой проверке.

Web/TG используют существующий backend AI service/agent, память и tools. Text и image имеют capability-aware ветки providers; новый параллельный runtime не требуется. Ключи, models, provider order, retries/fallback и safety prompts в Phase 1 не менять. Live доступность бесплатных моделей в этом аудите НЕ проверена.

### Persistence Matrix

| Flow | F5 | Reopen | Relogin | Вывод |
| --- | --- | --- | --- | --- |
| Registration/verification pending | Не принят | Не принят | Не принят | Реальное письмо/код не использовали; tests PASS не заменяют этот E2E |
| Unfinished onboarding | **FAIL, два воспроизведения** | Потеря ожидаема по тому же memory-only механизму; отдельно не принималась | Незавершённые ответы не server-saved | F1 |
| Finished onboarding | UI PASS | Отдельный reopen именно этого профиля не принят | API PASS: два frictions/direct/note | Completion persist настоящий |
| Profile | Повторные route loads видели snapshot | Новая вкладка восстановила сессию | API profile save/new login/context PASS | Не все поля протестированы |
| Food | UI PASS | Новая вкладка Today389 | UI+API PASS | Один настоящий продукт; не все intake paths |
| Water / AI water action | Последующие загрузки/Today500 PASS | Новая вкладка Today500 PASS | UI+API PASS | Не general-purpose AI correctness |
| Tasks | UI PASS | Отдельная новая вкладка именно reminder list не принята | API list PASS | Live delivery не подтверждена |
| Support | Повторная загрузка profile list видела тикет | Отдельный reopen thread не принят | API list PASS | Replies подтверждены API, не всеми UI состояниями |
| Memory | Повторная загрузка memory view PASS | Отдельный new-tab memory view не принят | API+UI PASS | Stale revision409; не native DB concurrency certification |
| Community | Source/test persistence; отдельный browser F5 не принят | Не принят | Recipient read через другую настоящую QA session PASS | Production rollout не принят |

## Сопоставление С Blueprint

| Blueprint capability | Что есть в master | Статус разрыва |
| --- | --- | --- |
| Mobile/Tablet/Desktop shell | Общий responsive header + bottom nav + разные page breakpoints | Три явных shell режима и desktop sidebar **НЕ НАЙДЕНО В ТЕКУЩЕМ MASTER** |
| Health center | BP/pulse в body report, assistant tools и profile context | Отдельный health dashboard/route **НЕ НАЙДЕНО В ТЕКУЩЕМ MASTER** |
| Labs | Общий assistant/photo context не является структурированным журналом анализов | Typed labs upload/history/result detail **НЕ НАЙДЕНО В ТЕКУЩЕМ MASTER** |
| Pregnancy/partner | WomenHealthOverview, limited timeline projection, invite/accept; family lifecycle types | Модуль существует; cycle/postpartum/child stages отдельно UI не приняты, не объявлять всю Family Journey готовой |
| Organizer/calendar | Настоящие reminder/task endpoints и scheduler | Month/week calendar UI **НЕ НАЙДЕНО В ТЕКУЩЕМ MASTER** |
| Community feed/profile/followers | V2 profiles/people/mutual connections/direct messages + read-only legacy archive | Новый public feed/posts/comments/followers **НЕ НАЙДЕНО В ТЕКУЩЕМ MASTER**; archive не заменяет feed |
| Assistant voice | Статичная строка shop voice; speech recognition еды есть отдельно | **UI EXIST / BACKEND ACTION NOT FOUND** для голоса/TTS помощника |
| Premium purchase/manage | PremiumAccessCard показывает prices/status, не checkout; status может приходить с профилем | **UI EXIST / BACKEND ACTION NOT FOUND** для purchase/billing chain; не выдавать информационную карточку за платёж |
| Achievements | Server-owned companion rewards/progression и progress card | Отдельная achievement gallery/route **НЕ НАЙДЕНО В ТЕКУЩЕМ MASTER**, награды не отсутствуют целиком |
| Notifications | Настройки в Profile + HabitReminderAgent + shared reminder scheduler | Модуль есть; отдельного notification inbox/route **НЕ НАЙДЕНО В ТЕКУЩЕМ MASTER** |
| Support | Настоящие tickets/messages/admin roles; user entry внутри Profile | Не missing backend; отдельного /support route нет и он не нужен для признания модуля существующим |
| Account-name pencil | Есть в текущей незакоммиченной рабочей копии | **НЕ НАЙДЕНО В ТЕКУЩЕМ MASTER**; не добавлять повторную реализацию |

Это не поручение создавать перечисленные отсутствующие модули. Blueprint шире существующей реализации; новые capabilities требуют отдельного решения. Phase 1 должен улучшить путь к уже существующим функциям.

## Выполненные Проверки

Все команды ниже выполнялись в committed snapshot, не в изменённой рабочей копии.

| Проверка | Результат | Evidence |
| --- | --- | --- |
| `npm test` | **PASS: 242 files, 1697 tests** | [Log](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-tests.log) |
| `npm run lint -- --quiet` | **PASS**, exit0 | [Log](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-lint.log) |
| `npm run build` | **PASS**, TypeScript noEmit + Vite | [Log](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-build.log) |
| `npm run audit:bundle` | **PASS**, 159 JS chunks, 3 initial assets, 1110.09KiB initial payload (не gzip) | [Log](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-bundle.log) |
| `npm run audit:seo` | **PASS19**, несмотря на F13 | [Log](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-seo.log) |
| `npm run audit:architecture` | **PASS**, 774 modules / 2811 dependencies | [Log](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-architecture.log) |
| `npm run audit:cycles` | **PASS**, 351 files, no circular dependency | [Log](D:/GO_IT/2026/calorie-meal-planner/smart-nutrition/logs/master-audit-cycles.log) |
| Специальные AI/provider tests | Входят в общий vitest PASS, отдельный live API smoke не выполнялся | Существующие ai.service/providerRouting/controller/memory tests |
| Browser/API functional QA | Есть PASS, FAIL(F1) и NOT VERIFIED, см. matrix | Не blanket PASS |
| Separate typecheck | Включён в build; отдельного npm typecheck script нет | package.json |
| E2E runner | Отдельного npm e2e script нет; использован local browser + HTTP сценарии | Не заявлен Playwright CLI run |
| Native Mongo replica set / PostgreSQL | **NOT RUN**: SN_NATIVE_QA_MONGO_URI и SN_NATIVE_QA_POSTGRES_URL не настроены | Рабочие connections для испытаний не использовали |

`audit:contracts` отдельно в snapshot не запускался: он опирается на `git ls-files`, а archive не имеет собственного git index. Запуск против родительского checkout выдал бы не тот baseline. Нельзя называть это master contract PASS. Полный release gate, dependency/security network audit, production email/TG/LLM и новая PageSpeed оценка также не выполнялись. Присланные Performance96/A11y90/BP100/SEO100 остаются внешним baseline, не новым измерением этого аудита.

## Phase 1 На Утверждение

Цель: единая навигация и предсказуемая рабочая рамка для **существующих** страниц. Не redesign всех модулей сразу. После каждой части показать результат до распространения следующей.

### 1A. Shell И Navigation

Режимы по blueprint: mobile <768, tablet 768-1199 с portrait/landscape поведением, desktop >=1200. Не менять глобальные MUI breakpoints вслепую: shell-specific правила должны не переопределять расчёты/условия всех domain компонентов.

Mobile: сохранить пять primary destinations Today/Food/Assistant/Progress/More; одинаковое открытие assistant chat. Tablet: компактная rail/drawer navigation; landscape может показывать больше контекста без mobile bar на desktop ширинах. Desktop: компактная постоянная навигация, Organizer доступен напрямую. Сохранить role/women context фильтры, aliases и back navigation. Onboarding получает минимальный shell без бесполезных прыжков в guard.

Файлы:

- `src/app/layouts/AppLayout.tsx`, `src/app/layouts/AppLayout.test.tsx`.
- `src/app/navigation/appNavigation.ts`, `src/app/navigation/appNavigation.test.ts`.
- `src/index.css`, `src/shared/ui/PageShell.tsx`.

Проверки: матрица девяти размеров, роль USER/ADMIN, female/partner context, active-state nested route, More/back, 320 scrollbar, sticky tabs/bottom nav/composer без взаимного перекрытия. Не добавлять новых destination routes.

### 1B. Shared Controls, Tokens И Common States

Общий интерактивный hit area от44px без увеличения маленького glyph. Семантические light/dark text tokens, сохранённый visual style без превращения secondary text в white. Имена icon controls, focus ring и keyboard behavior обязательны. `aria-current`, `aria-expanded`, `aria-controls` сохранить.

Один page-level loading skeleton вместо бессмысленного route-level Pacman; loading/error/empty/pending должны отражать настоящий запрос. Auth restore/retry остаются существующим механизмом, не изображать выдуманный прогресс. Stable constraints для page header, tabs и compact controls.

Файлы:

- `src/shared/theme/AppThemeProvider.tsx`, `src/shared/ui/SectionTabs.tsx`, `src/shared/ui/SectionTabs.test.tsx`, `src/shared/ui/SectionTabsLocalization.contract.test.ts`.
- `src/shared/ui/AIMasterBlueprintPanel.tsx`, `src/shared/ui/AIMasterBlueprintPanel.mobileContract.test.tsx`.
- `src/features/profile/ProfileSectionTabs.tsx`, `src/App.tsx`; существующие `LoadingSkeleton`, `LazyModuleBoundary` переиспользовать.
- `src/pages/LandingPage.tsx` только shared accessibility integration с уже имеющимися локальными изменениями; не переделывать hero/copy/layout в этом подпакете.

Проверки: hit-area DOM rectangles, фокус/имя toggle, carousel keyboard/current, цвета на реальных поверхностях light/dark, отсутствие новых eager/vendor imports. Существующий bundle audit должен оставаться PASS. Все mobile формы/клавиатуры не считаются проверенными по jsdom.

### 1C. User / Admin Presentation

Один AdminCenter на `/admin`, не внутри личных settings. Операционные панели переиспользовать в admin context с **теми же** permissions. Account export/revoke/delete пользователя остаются на месте; не удалять функции и не расширять права ролей. `/admin` получает корректный h1. Provider/AI operations presentation из user settings переносить без изменения runtime API.

Пользовательский shell показывает факт сохранения, а не внутреннее устройство. UUID/raw diagnostics убрать из primary user presentation, сохранив server identifiers/correlation для admin/support. Никаких выдуманных «номеров обращения» и никакого сокрытия настоящей ошибки сохранения.

Файлы:

- `src/pages/ProfilePage.tsx`, `src/pages/AdminPage.tsx`, `src/features/platform/AdminCenterCard.tsx`.
- `src/features/profile/AccountDataCard.tsx`, существующий `src/features/profile/CloudSyncStatusCard.tsx`, `src/pages/AiCompanionPage.tsx` только presentation gates/placement.
- `src/features/support/SupportTicketList.tsx`, `src/features/support/SupportTicketThread.tsx`.
- `src/widgets/SyncStatusChip.tsx`, `src/pages/RegisterPage.tsx` только пользовательская подача статуса/correlation; server diagnostics не трогать.

Проверки: USER не видит admin controls/models/служебных IDs; ADMIN видит разрешённые diagnostics только в admin context; profile не содержит embedded AdminCenter; support thread identity и API не изменились; auth export/revoke/delete tests остаются PASS.

### Критерии Приёмки И Стоп-Условия

Каждая часть отдаётся с actual changed files, screenshots mobile/tablet/desktop, UK/PL, доказательствами focus/touch, test/lint/build и известными исключениями. Сначала показать 1A на Today/Food/Chat, затем утверждать остальные части. Изменения должны работать с уже имеющейся незакоммиченной accessibility/account-name работой, не заменять её второй реализацией.

После Phase 1 должны остаться те же APIs и подтверждённые действия; layout не увеличивает initial vendor set, не скрывает primary CTA и не ломает lazy recovery/auth. Текст и labels помещаются, нет document overflow при 320, нет nav/composer/sticky overlaps в проверенной матрице. Реальные Android/iOS/WebView проверки остаются отдельной приёмкой, пока не выполнены.

**F1 continuity и F2 supplement safety требуют отдельных явно утверждённых функциональных пакетов до объявления продукта готовым. Они не спрятаны внутрь UI Phase 1.** Длинные профильные/женские/recipe/AI sections и faux shop navigation после этого идут в соответствующие page phases. Отсутствующие labs/calendar/feed/billing не создаются автоматически.

### Что Категорически Не Трогать В Phase 1

- DB/schema/migration/storage adapters, canonical owner boundaries, memory revisions и server action receipts.
- AI keys/models/provider order/retry/fallback/prompts, второй AI runtime или новый agent layer.
- Food product-intake, units/nutrients, scanner lifecycle, photo confirmation, reward/coin authority и idempotency.
- Reminder parser/scheduler/delivery semantics, Telegram binding, partner sharing permissions.
- Auth cookies/session/2FA/verification/recovery, consent и account deletion semantics.
- CSP/CORS/unsafe-inline/HSTS preload, новые зависимости, агрессивное splitting/unused-JS, unrelated refactor.
- Реальные account data, owner role/name, рабочие БД; commits/push/deploy без отдельной команды.

## Фактические Изменения Этого Пакета

Только три отчётных файла: этот Markdown, route ledger CSV и viewport matrix CSV. Дополнительные логи/JSON/screenshots и изолированный snapshot находятся в ignored `logs/` как QA evidence. Существовавшие до аудита 11 modified tracked files и 4 untracked файла не откатывались и не изменялись этим пакетом.

**Остановка по требованию blueprint: аудит и Phase 1 proposal переданы; продуктовый код не переделан, Phase 1 не начат.**
