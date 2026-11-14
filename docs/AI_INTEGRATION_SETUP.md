# AI Integration Guide

Smart Nutrition currently has two assistant modes:

- `local-preview`: default mode, no cloud key required
- `remote-cloud`: optional backend runtime for `/api/ai`

The cloud runtime retains its existing text and vision loops, backed by one capability registry and shared technical cooldown. The default text route is Google -> Groq -> Cloudflare -> OpenRouter; the vision route is Google -> NVIDIA -> Cloudflare -> OpenRouter. Missing optional credentials are skipped. OpenAI-compatible transport is a protocol, not a paid OpenAI call.

Photo meal recognition:

- `/api/photo-analysis` uses the same backend-owned provider configuration as the assistant runtime and selects vision-capable providers when available.
- The request sends the user's profile language, meal type, diet style, and blocked ingredients so returned dish names, ingredients, cautions, and questions match the user's context.
- If the provider cannot identify the food honestly, the fallback asks for a clearer photo or manual correction. It must not return a fixed breakfast template or pretend that hidden ingredients were seen.
- Saving still requires user confirmation and then uses the canonical backend meal/product intake contract.

## Quick Start

### 1. Copy `render.env.example` to `.env`

Windows:
```bash
copy render.env.example .env
```

macOS / Linux:
```bash
cp render.env.example .env
```

### 2. Fill in the assistant runtime fields

Recommended: reuse the existing provider-specific keys. Do not overwrite an
existing `.env` or copy credentials into tracked files. `.env.example` is absent;
the maintained template is `render.env.example`.

```env
SMART_NUTRITION_GOOGLE_API_KEY=
SMART_NUTRITION_GROQ_API_KEY=
SMART_NUTRITION_OPENROUTER_API_KEY=
```

Optional, with safe defaults already provided in `render.env.example`:

```env
SMART_NUTRITION_ASSISTANT_PROVIDER=
SMART_NUTRITION_ASSISTANT_BASE_URL=https://api.openai.com/v1
SMART_NUTRITION_ASSISTANT_API_PATH=/chat/completions
SMART_NUTRITION_ASSISTANT_PROVIDER_ORDER=google,groq,nvidia,cloudflare,openrouter
SMART_NUTRITION_ASSISTANT_TEMPERATURE=0.4
SMART_NUTRITION_ASSISTANT_MEMORY_LIMIT=16
SMART_NUTRITION_ASSISTANT_TIMEOUT_MS=20000
SMART_NUTRITION_ASSISTANT_RETRY_COOLDOWN_MS=300000
```

`SMART_NUTRITION_ASSISTANT_PROVIDER_ORDER` controls the fallback order. Only
technical failures (HTTP 408/429/5xx, network errors and timeouts) advance to the
next eligible provider. A recent technical failure activates the shared cooldown.
HTTP 400/401/402/403/404/422, malformed/empty responses and unhelpful/refused
answers do not trigger another provider. Vision uses the same failure predicate
inside its existing modality-specific loop, without a second text runtime.

The dynamic free router is always last, even with an old explicit order. Sensitivity
policy can further restrict the route. See [capability routing](AI_CAPABILITY_ROUTING_2026-11-09.md)
for the capability matrix, privacy limits, verification evidence, and key activation.

### 3. Pick a provider

| Provider | Key format | Base URL | Example model |
|---|---|---|---|
| OpenAI | `sk-...` | `https://api.openai.com/v1` | `gpt-4.1-mini` |
| OpenRouter | `sk-or-...` | `https://openrouter.ai/api/v1` | `openrouter/free` |
| Groq | `gsk_...` | `https://api.groq.com/openai/v1` | `openai/gpt-oss-120b` |
| Google AI Studio | `AIza...` | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-3.8-flash` |

Examples:

Legacy explicit OpenAI override (paid, not part of the recommended free chain):
```env
SMART_NUTRITION_ASSISTANT_API_KEY=sk-...
SMART_NUTRITION_ASSISTANT_MODEL=gpt-4.1-mini
SMART_NUTRITION_ASSISTANT_PROVIDER=openai
SMART_NUTRITION_ASSISTANT_BASE_URL=https://api.openai.com/v1
```

OpenRouter:
```env
SMART_NUTRITION_ASSISTANT_API_KEY=sk-or-...
SMART_NUTRITION_ASSISTANT_MODEL=openrouter/free
SMART_NUTRITION_ASSISTANT_PROVIDER=openrouter
SMART_NUTRITION_ASSISTANT_BASE_URL=https://openrouter.ai/api/v1
```

Groq:
```env
SMART_NUTRITION_ASSISTANT_API_KEY=gsk_...
SMART_NUTRITION_ASSISTANT_MODEL=openai/gpt-oss-120b
SMART_NUTRITION_ASSISTANT_PROVIDER=groq
SMART_NUTRITION_ASSISTANT_BASE_URL=https://api.groq.com/openai/v1
```

Google AI Studio:
```env
SMART_NUTRITION_ASSISTANT_API_KEY=AIza...
SMART_NUTRITION_ASSISTANT_MODEL=gemini-3.8-flash
SMART_NUTRITION_ASSISTANT_PROVIDER=google
SMART_NUTRITION_ASSISTANT_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
```

### 3a. Configure the existing three providers together

Use the existing provider-specific credentials, not an additional set of keys.
`SMART_NUTRITION_ASSISTANT_*` remains a supported explicit legacy/custom override;
it is not required for this three-provider configuration.

Recommended role split:

- primary: Google AI Studio, `gemini-3.8-flash`
- secondary: Groq, `openai/gpt-oss-120b`
- last-resort: OpenRouter, `openrouter/free`
- optional pinned fallbacks: NVIDIA for vision, Cloudflare for text/vision

Example:

```env
SMART_NUTRITION_ASSISTANT_PROVIDER_ORDER=google,groq,nvidia,cloudflare,openrouter

SMART_NUTRITION_OPENROUTER_API_KEY=REUSE_EXISTING_OPENROUTER_KEY
SMART_NUTRITION_OPENROUTER_MODEL=openrouter/free
SMART_NUTRITION_OPENROUTER_HTTP_REFERER=https://smart-nutrition.club
SMART_NUTRITION_OPENROUTER_TITLE=Smart Nutrition

SMART_NUTRITION_GROQ_API_KEY=REUSE_EXISTING_GROQ_KEY
SMART_NUTRITION_GROQ_MODEL=openai/gpt-oss-120b
SMART_NUTRITION_GROQ_BASE_URL=https://api.groq.com/openai/v1

SMART_NUTRITION_GOOGLE_API_KEY=REUSE_EXISTING_GOOGLE_KEY
SMART_NUTRITION_GOOGLE_MODEL=gemini-3.8-flash
SMART_NUTRITION_GOOGLE_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
```

Do not set a Google/Groq/OpenRouter model without its matching key. Their template
model assignments remain empty and document defaults in comments. New optional
NVIDIA/Cloudflare model IDs may be set before credentials without blocking startup.

### 3b. Add optional NVIDIA / Cloudflare credentials

These names are already prepared in the ignored local `.env` and the maintained
`render.env.example` template. Fill the values only in local/backend secret storage:

```env
SMART_NUTRITION_NVIDIA_API_KEY=
SMART_NUTRITION_NVIDIA_MODEL=nvidia/nemotron-3.5-super-vl-120b-a12b
SMART_NUTRITION_CLOUDFLARE_API_TOKEN=
SMART_NUTRITION_CLOUDFLARE_ACCOUNT_ID=
SMART_NUTRITION_CLOUDFLARE_MODEL=@cf/qwen/qwen3.8-27b
SMART_NUTRITION_ASSISTANT_SENSITIVE_PROVIDERS=google,groq
```

Cloudflare needs both an API token authorized for Workers AI and a 32-character
hexadecimal account ID. Missing/incomplete optional credentials disable that provider;
an invalid configured account/model is a configuration error, not a hidden fallback.
Both use the existing compatible adapter; no additional SDK is needed. Server-side
env only: never put provider keys into `VITE_*` variables. Render secret files with
the same variable names are supported; changing local `.env` does not update Render.
Cloudflare chat joins the leading safety/context system messages into one initial
system message to satisfy the model template; no prompt content or history is lost.

After reviewing data-use terms, add `nvidia,cloudflare` to the pinned sensitivity
allowlist to enable them for clinical images/context. An empty allowlist disables
all sensitive external routing. `openrouter/free` is always excluded for sensitive
requests, including when explicitly allowlisted. Restart the backend after env edits.

## Compatibility And Free Tier Limits

- Text: the existing compatible adapter serves Google/Groq/Cloudflare/OpenRouter; Google native auth
  recovery remains within the same provider. Gemini 3.8 sampling parameters are
  omitted and reasoning uses `low`; Groq GPT-OSS also uses `low` reasoning with
  the existing bounded output budget.
- Structured JSON: existing vision requests use Google `responseMimeType` or
  compatible `response_format: json_object` plus application validation. NVIDIA uses
  prompt-generated JSON and application validation without forced `response_format`, not a
  guaranteed JSON Schema interface for ordinary chat. Invalid analysis ends in
  honest manual review, not model shopping.
- Vision order: Google -> NVIDIA -> Cloudflare -> OpenRouter, subject to sensitivity policy. Groq GPT-OSS is text-only and is skipped.
  OpenRouter free routing chooses a currently available compatible free model;
  image/JSON capacity and availability are not guaranteed.
- Tools: saved actions run through `assistantAgent` and canonical backend tools,
  not provider-native `tools`/`tool_choice`. No new model tool loop is introduced.
  Nutrition, health, family/pregnancy and Telegram retain the same prompts,
  canonical memory, context and saved-action confirmation contracts.
- Free Tier is an account/quota property, not an API guarantee of no charges.
  Keep Google/Groq on their free plans or configure zero spend limits in their
  consoles. No billing settings are changed by this migration. Google's free
  tier has different data-use terms; review them before sensitive health data.
  OpenRouter requests use only `openrouter/free`, without paid fallback IDs.
  NVIDIA's free endpoint is for prototype/trial use; Cloudflare's daily free allocation
  is limited and a paid Workers account can incur charges. This change does not alter billing.
- `OPENAI_API_KEY` is not enabled by this configuration. Direct paid OpenAI
  access is deliberately not added to the free-tier chain.

Verified provider references (2026-11-09):
[Gemini migration](https://ai.google.dev/gemini-api/docs/latest-model),
[Google pricing/data use](https://ai.google.dev/gemini-api/docs/pricing),
[Groq capabilities](https://console.groq.com/docs/model/openai/gpt-oss-120b),
[Groq limits](https://console.groq.com/docs/rate-limits),
[OpenRouter free routing](https://openrouter.ai/docs/guides/routing/routers/free-router).

### 4. Restart the backend

Docker:
```bash
docker compose down
docker compose up -d
```

Local backend:
```bash
npm run server:dev
```

## Verification

### Authenticated runtime status

PowerShell:
```powershell
Invoke-RestMethod https://smart-nutrition-sk5r.onrender.com/api/ai/status -WebSession $session
```

`curl`:
```bash
curl --cookie "$COOKIE_JAR" https://smart-nutrition-sk5r.onrender.com/api/ai/status
```

When the cloud runtime is configured correctly:

Use an authenticated session. Model/provider diagnostics are visible only to
HELPER, NUTRITIONIST and MODERATOR-or-higher roles. Normal accounts deliberately
receive `model: null` and `providers: []`; public health has no AI diagnostics.

- `configured` is `true` (configuration alone is not a live generation test)
- `model` matches the current primary provider
- `providers` lists the configured providers, priority, recent failures, and cooldown status
- `POST /api/ai` returns a `remote-cloud` response

## What the Cloud Runtime Adds

- assistant answers generated through the backend
- short multi-turn conversation memory in SQLite
- history retrieval via `GET /api/ai`
- history reset via `DELETE /api/ai`

## What Stays Local

- photo confirmation and manual correction (recognition runs on the backend)
- all offline/context fallback assistant behavior
- the app remains usable without any cloud key

## Troubleshooting

### `configured` is `false`

Make sure both of these are set:

```env
SMART_NUTRITION_ASSISTANT_API_KEY=...
SMART_NUTRITION_ASSISTANT_MODEL=...
```

### Provider returns 401

- API key is invalid
- key belongs to a different provider
- base URL points at the wrong provider
- OpenRouter-specific fallback fields such as `SMART_NUTRITION_OPENROUTER_API_KEY` are not set when that provider is in the fallback chain

### Provider returns 404

Check:

```env
SMART_NUTRITION_ASSISTANT_BASE_URL=...
SMART_NUTRITION_ASSISTANT_API_PATH=/chat/completions
```

### Requests time out

Increase:

```env
SMART_NUTRITION_ASSISTANT_TIMEOUT_MS=45000
```

For provider-specific fallbacks you can also raise:

```env
SMART_NUTRITION_OPENROUTER_TIMEOUT_MS=45000
SMART_NUTRITION_GROQ_TIMEOUT_MS=45000
SMART_NUTRITION_GOOGLE_TIMEOUT_MS=45000
```

### Container keeps the old config

Use `docker compose down` followed by `docker compose up -d` so the container is recreated with the new environment.

## Security Notes

- `.env` is gitignored
- never commit real API keys
- rotate cloud keys regularly

## Recommended Defaults

- development: Groq or OpenAI small models
- production: OpenAI or another stable OpenAI-compatible provider
