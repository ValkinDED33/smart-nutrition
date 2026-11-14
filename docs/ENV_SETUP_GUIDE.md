# КАК НАСТРОИТЬ `.env`

Проект работает в двух режимах:

- без облачного AI: контекстный ассистент доступен и без ключей
- с облачным AI: backend включает `/api/ai`, хранит историю диалога в настроенном backend storage и использует vision-capable провайдеры для фото еды

Важно: фото еды не должно быть шаблоном. `/api/photo-analysis` сначала пробует backend vision-provider с языком профиля, типом приёма пищи и ограничениями пользователя. Если фото плохое или провайдер не уверен, приложение честно просит сделать более светлое/чёткое фото или вручную поправить ингредиенты перед сохранением.

## Шаг 1: Создай `.env`

Если у тебя чистый checkout, файла `.env` еще нет.
Существующий `.env` не перезаписывай: ключи сохраняем без изменений.

Windows:
```bash
copy render.env.example .env
```

macOS / Linux:
```bash
cp render.env.example .env
```

## Шаг 2: Заполни базовые переменные

Минимум проверь эти значения:

```env
NODE_ENV=development
SMART_NUTRITION_JWT_SECRET=replace-with-a-long-random-secret-at-least-32-chars
SMART_NUTRITION_API_PORT=8787
```

Если запускаешь production на Render/Docker, обязательно поставь свой длинный
`SMART_NUTRITION_JWT_SECRET` и `NODE_ENV=production` в environment самого
сервиса. Для локального `.env`, который читает Vite, не ставь
`NODE_ENV=production`: `npm run server:check` сам включает production readiness
mode и не требует этого флага в `.env`.

Для Vercel-фронтенда и отдельного backend-домена не используй `loopback URL` в
frontend build env. На Vercel поставь:

```env
VITE_SMART_NUTRITION_API_BASE_URL=https://smart-nutrition-sk5r.onrender.com/api
```

На backend-хосте поставь:

```env
NODE_ENV=production
SMART_NUTRITION_APP_BASE_URL=https://smart-nutrition.club
SMART_NUTRITION_CORS_ORIGINS=https://smart-nutrition.club,https://www.smart-nutrition.club
SMART_NUTRITION_AUTH_COOKIE_SAME_SITE=None
SMART_NUTRITION_AUTH_COOKIE_SECURE=true
```

Если backend и frontend обслуживаются одним Node-процессом из `dist`, отдельный
`VITE_SMART_NUTRITION_API_BASE_URL` можно оставить пустым: приложение само
проверит `/api` на текущем origin.

## Шаг 3: Если нужен облачный ассистент, добавь `SMART_NUTRITION_ASSISTANT_*`

Для включения backend assistant runtime нужны как минимум:

```env
SMART_NUTRITION_ASSISTANT_API_KEY=
SMART_NUTRITION_ASSISTANT_MODEL=
```

Остальные поля можно оставить из `render.env.example` по умолчанию:

```env
SMART_NUTRITION_ASSISTANT_BASE_URL=https://api.openai.com/v1
SMART_NUTRITION_ASSISTANT_API_PATH=/chat/completions
SMART_NUTRITION_ASSISTANT_PROVIDER_ORDER=google,groq,nvidia,cloudflare,openrouter
SMART_NUTRITION_ASSISTANT_TEMPERATURE=0.4
SMART_NUTRITION_ASSISTANT_MEMORY_LIMIT=16
SMART_NUTRITION_ASSISTANT_TIMEOUT_MS=20000
```

## Шаг 4: Выбери провайдера

Backend ожидает OpenAI-compatible Chat Completions API. Ниже готовые примеры.

### OpenAI
```env
SMART_NUTRITION_ASSISTANT_API_KEY=sk-...
SMART_NUTRITION_ASSISTANT_MODEL=gpt-4.1-mini
SMART_NUTRITION_ASSISTANT_BASE_URL=https://api.openai.com/v1
```

### OpenRouter
```env
SMART_NUTRITION_ASSISTANT_API_KEY=sk-or-...
SMART_NUTRITION_ASSISTANT_MODEL=openrouter/free
SMART_NUTRITION_ASSISTANT_PROVIDER=openrouter
SMART_NUTRITION_ASSISTANT_BASE_URL=https://openrouter.ai/api/v1
```

### Groq
```env
SMART_NUTRITION_ASSISTANT_API_KEY=gsk_...
SMART_NUTRITION_ASSISTANT_MODEL=openai/gpt-oss-120b
SMART_NUTRITION_ASSISTANT_BASE_URL=https://api.groq.com/openai/v1
```

### Google AI Studio (OpenAI-compatible endpoint)
```env
SMART_NUTRITION_ASSISTANT_API_KEY=AIza...
SMART_NUTRITION_ASSISTANT_MODEL=gemini-3.8-flash
SMART_NUTRITION_ASSISTANT_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
```

## Capability-Aware Provider Priority

If you want:

- primary: Google AI Studio
- secondary: Groq
- last-resort: OpenRouter Free Router

Optional NVIDIA (vision) and Cloudflare (text/vision) fit before OpenRouter.
Their variables and sensitive-context restrictions are documented in
[AI integration](AI_INTEGRATION_SETUP.md#3b-add-optional-nvidia--cloudflare-credentials).

use:

```env
SMART_NUTRITION_ASSISTANT_PROVIDER_ORDER=google,groq,nvidia,cloudflare,openrouter

SMART_NUTRITION_OPENROUTER_API_KEY=REUSE_EXISTING_OPENROUTER_KEY
SMART_NUTRITION_OPENROUTER_MODEL=openrouter/free

SMART_NUTRITION_GROQ_API_KEY=REUSE_EXISTING_GROQ_KEY
SMART_NUTRITION_GROQ_MODEL=openai/gpt-oss-120b

SMART_NUTRITION_GOOGLE_API_KEY=REUSE_EXISTING_GOOGLE_KEY
SMART_NUTRITION_GOOGLE_MODEL=gemini-3.8-flash
```

## Шаг 5: Перезапусти backend

Если работаешь через Docker:

```bash
docker compose down
docker compose up -d
```

Если работаешь без Docker, просто перезапусти `npm run server:dev` или `npm run start`.

## Шаг 6: Проверь, что runtime поднялся

PowerShell:
```powershell
Invoke-RestMethod https://smart-nutrition-sk5r.onrender.com/api/ai/status -WebSession $session
```

`curl`:
```bash
curl --cookie "$COOKIE_JAR" https://smart-nutrition-sk5r.onrender.com/api/ai/status
```

Ожидаемый результат:

- `configured` равно `true`
- `model` показывает выбранную модель

## Что это включает

- облачный `/api/ai`
- сохранение короткой истории диалога в SQLite
- backend-ответы для assistant card в UI
- backend `/api/photo-analysis` через настроенных vision-capable providers
- честный fallback для плохих/неуверенных фото: приложение просит более светлый и чёткий снимок или ручную правку ингредиентов

## Что это не включает

- автоматическое сохранение еды без проверки пользователя
- выдуманные продукты, если фото плохое или провайдер не уверен

Фото еды не должно быть шаблоном: анализ может подготовить только review-first результат, а сохранение происходит после проверки пользователя через backend-confirmed meal flow.
