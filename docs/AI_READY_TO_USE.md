# AI Integration Ready

The repo is ready for an optional cloud assistant runtime.

What already works:

- context fallback assistant without any paid API keys
- backend route `POST /api/ai`
- backend history routes on `GET` / `DELETE /api/ai`
- backend-owned conversation memory through the configured storage provider
- backend photo meal analysis through configured vision-capable providers, with an honest fallback when the photo/provider cannot produce a reliable draft

What you still need to do:

1. For a fresh checkout only, use `render.env.example`; never overwrite existing keys
2. Reuse existing Google, Groq and OpenRouter provider-specific keys
3. Use the existing three-provider block below; optional NVIDIA/Cloudflare credentials are described in [the integration guide](AI_INTEGRATION_SETUP.md#3b-add-optional-nvidia--cloudflare-credentials)
4. Keep `SMART_NUTRITION_ASSISTANT_PROVIDER_ORDER=google,groq,nvidia,cloudflare,openrouter`; capability routing selects the right providers
5. Leave the generic assistant override unset when using provider-specific keys
6. Restart the backend

Legacy explicit OpenAI override (paid, not enabled by the recommended chain):

```env
SMART_NUTRITION_ASSISTANT_API_KEY=sk-...
SMART_NUTRITION_ASSISTANT_MODEL=gpt-4.1-mini
SMART_NUTRITION_ASSISTANT_BASE_URL=https://api.openai.com/v1
SMART_NUTRITION_ASSISTANT_API_PATH=/chat/completions
```

OpenRouter example:

```env
SMART_NUTRITION_ASSISTANT_API_KEY=sk-or-...
SMART_NUTRITION_ASSISTANT_MODEL=openrouter/free
SMART_NUTRITION_ASSISTANT_PROVIDER=openrouter
SMART_NUTRITION_ASSISTANT_BASE_URL=https://openrouter.ai/api/v1
SMART_NUTRITION_ASSISTANT_PROVIDER_ORDER=google,groq,nvidia,cloudflare,openrouter
```

Groq example:

```env
SMART_NUTRITION_ASSISTANT_API_KEY=gsk_...
SMART_NUTRITION_ASSISTANT_MODEL=openai/gpt-oss-120b
SMART_NUTRITION_ASSISTANT_BASE_URL=https://api.groq.com/openai/v1
```

Google AI Studio example:

```env
SMART_NUTRITION_ASSISTANT_API_KEY=AIza...
SMART_NUTRITION_ASSISTANT_MODEL=gemini-3.8-flash
SMART_NUTRITION_ASSISTANT_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
```

Existing providers, with optional fallbacks skipped until configured:

```env
SMART_NUTRITION_ASSISTANT_PROVIDER_ORDER=google,groq,nvidia,cloudflare,openrouter

SMART_NUTRITION_OPENROUTER_API_KEY=REUSE_EXISTING_OPENROUTER_KEY
SMART_NUTRITION_OPENROUTER_MODEL=openrouter/free

SMART_NUTRITION_GROQ_API_KEY=REUSE_EXISTING_GROQ_KEY
SMART_NUTRITION_GROQ_MODEL=openai/gpt-oss-120b

SMART_NUTRITION_GOOGLE_API_KEY=REUSE_EXISTING_GOOGLE_KEY
SMART_NUTRITION_GOOGLE_MODEL=gemini-3.8-flash
```

Verification:

PowerShell:
```powershell
Invoke-RestMethod https://smart-nutrition-sk5r.onrender.com/api/ai/status -WebSession $session
```

Expected:

- `configured` is `true`
- `model` matches your selected model

`/api/ai/status` requires an authenticated session. Public `/api/health` does not
expose provider diagnostics. Normal users receive no model/provider details;
diagnostics require HELPER, NUTRITIONIST or MODERATOR-or-higher access.
A configured status is not proof of a live reply.
Free quotas/data-use terms depend on the provider account; paid OpenAI is not in
this chain. Fallback happens only for technical failures, not answer quality.

Photo meal behavior:

- `/api/photo-analysis` first tries configured vision-capable providers from the assistant provider chain
- the request includes the user's app language, diet style, and blocked ingredients
- low-confidence or unclear photos require user review before saving
- the fallback must not invent a generic meal; it may only use user-confirmed photo history or ask for a better/manual correction

See:

- `AI_SETUP_CHEATSHEET.md` for the short version
- `AI_INTEGRATION_SETUP.md` for the full walkthrough
