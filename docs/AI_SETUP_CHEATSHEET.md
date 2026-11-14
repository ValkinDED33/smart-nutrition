# AI Setup Cheat Sheet

## 1. Create `.env`

For a fresh checkout only. Keep an existing `.env` and its keys unchanged.

Windows:
```bash
copy render.env.example .env
```

macOS / Linux:
```bash
cp render.env.example .env
```

## 2. Pick an OpenAI-compatible provider

Recommended: reuse Google/Groq/OpenRouter keys. Optional NVIDIA/Cloudflare variables,
separate text/vision routes, and the sensitive-data allowlist are in the
[integration guide](AI_INTEGRATION_SETUP.md#3b-add-optional-nvidia--cloudflare-credentials).
Legacy explicit OpenAI configuration below is paid and is not automatically enabled.

- OpenAI: [https://platform.openai.com/api-keys](https://platform.openai.com/api-keys)
- OpenRouter: [https://openrouter.ai/keys](https://openrouter.ai/keys)
- Groq: [https://console.groq.com/keys](https://console.groq.com/keys)
- Google AI Studio: [https://aistudio.google.com/app/apikey](https://aistudio.google.com/app/apikey)

## 3. Paste one of these blocks into `.env`

OpenAI:
```env
SMART_NUTRITION_ASSISTANT_API_KEY=sk-...
SMART_NUTRITION_ASSISTANT_MODEL=gpt-4.1-mini
SMART_NUTRITION_ASSISTANT_BASE_URL=https://api.openai.com/v1
SMART_NUTRITION_ASSISTANT_API_PATH=/chat/completions
```

OpenRouter:
```env
SMART_NUTRITION_ASSISTANT_API_KEY=sk-or-...
SMART_NUTRITION_ASSISTANT_MODEL=openrouter/free
SMART_NUTRITION_ASSISTANT_PROVIDER=openrouter
SMART_NUTRITION_ASSISTANT_BASE_URL=https://openrouter.ai/api/v1
SMART_NUTRITION_ASSISTANT_API_PATH=/chat/completions
```

Groq:
```env
SMART_NUTRITION_ASSISTANT_API_KEY=gsk_...
SMART_NUTRITION_ASSISTANT_MODEL=openai/gpt-oss-120b
SMART_NUTRITION_ASSISTANT_BASE_URL=https://api.groq.com/openai/v1
SMART_NUTRITION_ASSISTANT_API_PATH=/chat/completions
```

Google AI Studio:
```env
SMART_NUTRITION_ASSISTANT_API_KEY=AIza...
SMART_NUTRITION_ASSISTANT_MODEL=gemini-3.8-flash
SMART_NUTRITION_ASSISTANT_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
SMART_NUTRITION_ASSISTANT_API_PATH=/chat/completions
```

Existing providers with capability-aware priority (optional credentials may be absent):

```env
SMART_NUTRITION_ASSISTANT_PROVIDER_ORDER=google,groq,nvidia,cloudflare,openrouter

SMART_NUTRITION_OPENROUTER_API_KEY=REUSE_EXISTING_OPENROUTER_KEY
SMART_NUTRITION_OPENROUTER_MODEL=openrouter/free

SMART_NUTRITION_GROQ_API_KEY=REUSE_EXISTING_GROQ_KEY
SMART_NUTRITION_GROQ_MODEL=openai/gpt-oss-120b

SMART_NUTRITION_GOOGLE_API_KEY=REUSE_EXISTING_GOOGLE_KEY
SMART_NUTRITION_GOOGLE_MODEL=gemini-3.8-flash
```

## 4. Restart the backend

Docker:
```bash
docker compose down
docker compose up -d
```

Local Node server:
```bash
npm run server:dev
```

## 5. Verify

PowerShell:
```powershell
Invoke-RestMethod https://smart-nutrition-sk5r.onrender.com/api/ai/status -WebSession $session
```

Expected:

- `configured` is `true`
- `model` matches your selected model

The status route requires an authenticated session; model/provider details are
restricted to HELPER, NUTRITIONIST and MODERATOR-or-higher roles.

## Common Issues

| Issue | Fix |
|---|---|
| `configured` is `false` | Set both `SMART_NUTRITION_ASSISTANT_API_KEY` and `SMART_NUTRITION_ASSISTANT_MODEL` |
| 401 from provider | Check the API key and provider base URL |
| 404 from provider | Check `SMART_NUTRITION_ASSISTANT_BASE_URL` and `SMART_NUTRITION_ASSISTANT_API_PATH` |
| timeout | Increase `SMART_NUTRITION_ASSISTANT_TIMEOUT_MS` |
| backend still uses old values | Recreate the container instead of just `restart` |

## Honest Note

- context fallback assistant still works without cloud keys
- photo recognition uses the existing backend vision-capable providers: Google
  then OpenRouter; text-only Groq is skipped and saving needs confirmation
- fallback is technical-only; invalid keys, bad JSON and model refusals do not
  start a new provider request
- provider free quotas and data-use terms still apply; see
  [the integration guide](AI_INTEGRATION_SETUP.md#compatibility-and-free-tier-limits)
