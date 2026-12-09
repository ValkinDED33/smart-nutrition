# Smart Nutrition: Phase 1B

Дата: 2026-11-16. Работа выполнена поверх локального Phase 1A на текущем master. Предыдущие изменения accessibility, llms.txt и имени пользователя сохранены.

**Статус: shared controls, tokens и loading presentation реализованы и проверены локально. Не blanket production-ready. Commit, push и deploy не выполнялись. Phase 1C не начат.**

## Реализовано

- Общие MUI buttons, icon tools, toggles и clickable chips получили базовую зону нажатия от 44 px; неинтерактивные badges не увеличены. Вкладки SectionTabs теперь имеют высоту минимум 44 px во всех режимах. Явные 40 px у быстрых вопросов чата также заменены на 44 px.
- Фокус общих контролов использует непрозрачный accent outline 2 px. Для горизонтальных вкладок outline помещён внутрь, чтобы scroll container его не обрезал. Roving tabindex, стрелки, Home/End, aria-current и обработчики действий сохранены.
- Кнопка языка и выбранные MUI primary controls используют цвета текущей темы. Меню фокусирует выбранный язык, поддерживает стрелки и возвращает фокус после Escape через существующий transition lifecycle, без таймеров. Disabled-кнопка обёрнута для корректного Tooltip во время cloud save.
- В action hub устранены недостаточный контраст eyebrow, прозрачный secondary text, неназванный icon toggle и декоративный слой поверх текста. Содержимое поднято над декором; изображения и реальные action handlers не заменялись.
- Suspense для страницы перенесён внутрь AppLayout: при загрузке route chunk остаются header и навигация. Переиспользован LoadingSkeleton с unframed page-вариантом и локализованным aria-label. Никакого выдуманного процента загрузки или искусственных задержек.
- В «Еде» выбранный lazy-инструмент использует тот же skeleton вместо второго Pacman. Видимый текст loading status и LazyModuleBoundary с recovery сохранены. SessionRestoreFallback, auth retry и ветка начальной загрузки в ProtectedRoute не менялись.
- Подпись компактного плавающего помощника теперь направлена внутрь страницы, когда dock находится слева. На 768 px её границы были x=129.26..255.26 при правом крае rail x=72, без выхода за viewport.

## Цвета И Контраст

| Элемент | До | После |
| --- | --- | --- |
| Light secondary token | `#64748b` | `#52627a` |
| Dark primary / language text | `#0f766e` | `#5eead4` |
| Action-hub eyebrow | `#22d3ee` в обеих темах | `--sn-accent`: light `#0f766e`, dark `#5eead4` |
| Action-hub secondary | прозрачный rgba | `--sn-text-secondary-strong`: light `#475569`, dark `#cbd5e1` |
| Light primary action gradient | brand stops `#0f766e / #14b8a6 / #65a30d` | action stops `#0f766e / #0d8072 / #4d7c0f`, текст white |
| Dark primary action text | white | `#022c22` на прежних ярких stops `#14b8a6 / #22d3ee / #84cc16` |

Декоративный brand gradient не менялся. Добавлен отдельный action-gradient token; весь secondary text не превращён в white.

Контрольные значения по MUI getContrastRatio: light secondary на `#d0f3e6` вырос с 3.99:1 до 5.22:1; language accent на dark-поверхности `#0f172a` с 3.25:1 до 12.03:1. Самый слабый stop primary action: light 4.84:1, dark 6.12:1. Тест также проверяет промежуточные RGB-смеси между stops и semantic text на нескольких светлых/тёмных поверхностях, минимум 4.5:1. Это проверка изменённых общих компонентов, не сертификация каждого текста всего сайта. Ошибка декоративного overlay проверена дополнительно снимками: одного computed color для неё недостаточно.

## Проверки

| Команда | Результат |
| --- | --- |
| `npm test` | PASS: 1743 теста, 246 файлов |
| `npm run lint -- --quiet` | PASS |
| `npm run build` | PASS |
| `npm run audit:bundle` | PASS: 158 JS chunks, 3 initial assets, 1115.61 KiB initial payload |
| `npm run audit:contracts` | PASS: 177 проверок |
| `npm run audit:architecture` | PASS |
| `npm run audit:cycles` | PASS |
| `npm run audit:dead` | PASS |
| `npm run audit:deps` | PASS |
| `npm run audit:seo` | PASS: 19 проверок |
| `git diff --check` | PASS |

Initial asset count остался равным 3. В сравнении с Phase 1A payload увеличился на 1.90 KiB, приблизительно 0.17%; новых initial vendor chunks нет. Большой three-core остаётся lazy и принят существующим audit. Новая оценка Lighthouse, FCP/LCP на устройстве и полный production release gate не выполнялись. Одно промежуточное lint-падение относилось к export компонента в ignored QA harness; исправлено без отключения правила, итоговый lint зелёный.

## Браузер

Стенд `http://127.0.0.1:5229`, API 4429, отдельная QA SQLite от Phase 1A. Реальные аккаунты/рабочая БД, внешние AI, почта и Telegram не использовались. Сохранённая ранее синтетическая еда восстановилась после повторного входа; чатовые запросы не отправлялись.

- 54 геометрические проверки Today/Food/Chat: 320, 360, 390, 600, 768, 1024, 1199, 1200, 1440 px, UK light/dark. Ещё 9: те же три экрана на 320/768/1440 px, PL light. Во всех 63 нет document overflow и проверенных кнопок/chips ниже 44 px. Это не 63 полных функциональных сценария.
- Landing: 320/390/1440 px, обе темы; все шесть carousel indicators имеют 44x44 px, Enter выбирает слайд, aria-current остаётся у одного элемента, keyboard focus сохраняется. Прежние тексты, hero и carousel implementation не переписывались.
- Shared-controls fixture: три ширины в двух темах; icon toggle 44x44, mobile toggle высотой 44, раскрытие и callback действия работают. Проверены настоящий unresolved lazy Promise, skeleton и последующее завершение. Это тестовый harness, не новый route приложения; файлы в ignored logs, в production build не входят.
- React DOM тест проверяет непосредственно AppLayout: header и navigation остаются теми же DOM-элементами во время suspense и после загрузки. В page skeleton нет вложенных Paper-карточек или fake progressbar.
- На 390x560 фокусированный textarea заканчивался на y=318.68, нижняя навигация начиналась на y=482.67; пересечения нет. Быстрые вопросы: 44 px. Это CSS viewport, не настоящая экранная клавиатура.
- После исправления disabled Tooltip повторное сохранение UK/PL/UK не добавило console errors или warnings. Старые React Redux предупреждения о selectors остаются отдельной задачей; они уже были в исходном аудите, не скрывались и не исправлялись побочным рефакторингом.

Локальные доказательства: `logs/phase1b-browser.json`, `logs/phase1b-console-after-fix.json`, `logs/phase1b-*.log`. Основные снимки: `phase1b-today-390-light.jpg`, `phase1b-today-390-dark.jpg`, `phase1b-today-1440-light.jpg`, `phase1b-food-768-light.jpg`, `phase1b-chat-390-short-light.jpg`, `phase1b-shared-controls-light.jpg`, `phase1b-shared-controls-dark.jpg`, `phase1b-shared-controls-pending.jpg`. В evidence-файлах результаты отделены от ранних переходных кадров; viewport возвращён к обычному размеру.

## Файлы Phase 1B

- `src/App.tsx`, `src/app/layouts/AppLayout.tsx`, `src/app/layouts/AppLayout.interaction.test.tsx`.
- `src/shared/theme/AppThemeProvider.tsx`.
- `src/shared/components/LanguageMenuButton.tsx`, `LanguageMenuButton.contract.test.ts`.
- `src/shared/ui/SectionTabs.tsx`, `AIMasterBlueprintPanel.tsx`, `LoadingSkeleton.tsx`, новый `SharedControls.accessibility.test.tsx`.
- `src/features/assistant/AssistantRuntimeCard.tsx` (только размеры controls), `AssistantRuntimeCard.contract.test.ts`.
- `src/pages/MealBuilderPage.tsx` (только loading presentation), `MealBuilderPage.contract.test.ts`.
- `src/widgets/GlobalAssistantLayer.tsx` (только положение подписи), `GlobalAssistantLayer.test.tsx`.
- Этот отчёт. ProfileSectionTabs получает общие улучшения через существующий SectionTabs, отдельная реализация не создавалась.

## Что Осталось

Следующий пакет: Phase 1C, разделение user/admin presentation при тех же permissions и APIs. P1 continuity незавершённой анкеты и supplement safety остаются отдельными функциональными пакетами. Плотность содержимого остальных страниц не объявляется завершённой этим shared UI-пакетом.

DB/schema, provider order/models/prompts/keys, AI memory, tools, food intake, scanner lifecycle, Telegram/reminders, partner permissions, auth/security semantics, CSP/CORS/HSTS не менялись. Real-device/Safari/PWA/WebView/camera и production integration smoke здесь не сертифицированы. Проектная .codex knowledge layer не редактировалась: она read-only в текущем окружении; фактический локальный статус зафиксирован в этом отчёте.
