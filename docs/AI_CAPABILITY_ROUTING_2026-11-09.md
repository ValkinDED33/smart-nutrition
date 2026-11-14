# Capability-Aware AI Routing

Local implementation began 2026-11-09; owner-supplied key activation verified 2026-11-10.
No commit, push, deployment, agent-created API key,
production database access, real Telegram delivery, or real medical-content smoke.
Existing dirty-tree changes from the preceding model migration are preserved.

## Architecture

Before this stage, `server/config.mjs` assembled one ordered provider list;
`ai.service.mjs` held text cooldown and its existing text request/deadline loop;
`photo/visionAnalysis.mjs` independently filtered by provider ID. The technical
fallback predicate already lived in `ai.shared.mjs`. Google-native auth recovery
was an adapter concern. The backend agent executed saved actions before model calls.

Now `server/lib/aiProviderRegistry.mjs` owns provider identity, model defaults,
model capabilities, route eligibility, dynamic-router classification and sensitivity
filtering. Config still owns credentials/order. `getProviderRuntime(config)` in
`ai.shared.mjs` shares the existing in-process cooldown and safe routing events
across the existing text/vision loops, keyed by their shared server config object.
No second request/retry engine, SDK, Telegram router, or provider action loop exists.
Cooldown remains process-local, not distributed across backend instances.

Normal-data order with all credentials present:

- Text/chat/Telegram: Google -> Groq -> Cloudflare -> OpenRouter.
- Vision/photo/document intake: Google -> NVIDIA -> Cloudflare -> OpenRouter.
- Groq never receives images. NVIDIA is deliberately enabled only on vision routes.
- Dynamic free routing is always last, including with an older explicit order.
- Technical cooldown prioritizes healthy pinned providers, then cooling pinned
  providers, then the dynamic router. Existing bounded deadlines remain unchanged.

FAST/extraction is deferred: the registry can select `structured`, but a new light
model/lane would require separate configuration and acceptance. No speculative route
or unverified model has been introduced.

## Capability Matrix

| Provider / Model | Text | Vision | Structured | Tools |
| --- | --- | --- | --- | --- |
| Google / `gemini-3.8-flash` | yes | yes | JSON mode | documented |
| Groq / `openai/gpt-oss-120b` | yes | no | JSON mode | documented |
| NVIDIA / `nvidia/nemotron-3.5-super-vl-120b-a12b` | supported; route disabled | yes | prompt JSON + app validation | documented |
| Cloudflare / `@cf/qwen/qwen3.8-27b` | yes | yes | JSON mode | documented |
| OpenRouter / `openrouter/free` | dynamic | dynamic | dynamic JSON mode | dynamic |

Declared/model-documented capabilities and live acceptance are separate; current
live results are recorded in the 2026-11-10 activation section below.
Structured means JSON extraction followed by existing application validation, NOT
a new public JSON Schema guarantee for ordinary chat. NVIDIA hosted forced JSON
mode is not established by the referenced model example: the adapter omits
`response_format` and preserves prompt-plus-validation. Invalid JSON/schema stops
the loop instead of shopping for another model. OpenRouter receives the actual
image/JSON payload and `provider.require_parameters=true` to negotiate capabilities;
no fixed free model or paid fallback is assumed.

The tools column is discovery metadata only. Backend-agent and canonical tools
remain the sole owners of saved actions. No native `tools`/`tool_choice` execution
has been added. Nutrition, health, pregnancy/family prompts and business rules are
unchanged. Telegram text uses the same AI service; unclassified Telegram images
enter the existing universal vision intake as sensitive.

## Variables And Activation

The maintained backend template is `render.env.example`; `.env.example` does not
exist in this repo. Do not create a competing template or overwrite an existing env.
New variables are already prepared in the ignored local `.env`:

```ini
SMART_NUTRITION_NVIDIA_API_KEY=
SMART_NUTRITION_NVIDIA_MODEL=nvidia/nemotron-3.5-super-vl-120b-a12b
SMART_NUTRITION_CLOUDFLARE_API_TOKEN=
SMART_NUTRITION_CLOUDFLARE_ACCOUNT_ID=
SMART_NUTRITION_CLOUDFLARE_MODEL=@cf/qwen/qwen3.8-27b
SMART_NUTRITION_ASSISTANT_SENSITIVE_PROVIDERS=google,groq
```

The last line is the conservative code/template default, NOT a legal/privacy
approval. The ignored local env explicitly includes pinned `nvidia,cloudflare`
for the requested clinical/document chain; neither can receive traffic before its
credentials are supplied. Review terms before activation and narrow this allowlist
when necessary. Even explicitly adding `openrouter` cannot enable dynamic routing
for sensitive requests. An empty allowlist denies all sensitive external routing.

Existing variables remain named the same, with these values/defaults:

```ini
SMART_NUTRITION_ASSISTANT_PROVIDER_ORDER=google,groq,nvidia,cloudflare,openrouter
SMART_NUTRITION_GOOGLE_MODEL=gemini-3.8-flash
SMART_NUTRITION_GROQ_MODEL=openai/gpt-oss-120b
SMART_NUTRITION_OPENROUTER_MODEL=openrouter/free
```

Only fill NVIDIA key and/or Cloudflare token plus 32-hex-character account ID;
restart the backend. Both optional provider model IDs can be set without keys.
Missing/incomplete optional credentials skip the provider without bootstrap failure.
With credentials, malformed account IDs or unknown optional models fail config
validation rather than being hidden by fallback. Existing provider-specific keys
are unchanged. Render secret files named after the new credential variables are
supported. Local env changes do not update production Render env; credentials and
the new non-secret settings must be configured there separately by the owner.
Never put these secrets in `VITE_*`, tracked files, logs or screenshots.

Official endpoints (both use the existing OpenAI-compatible HTTP adapter):

- NVIDIA: `https://integrate.api.nvidia.com/v1/chat/completions`.
- Cloudflare: `https://api.cloudflare.com/client/v4/accounts/{accountId}/ai/v1/chat/completions`.

Google-native transport and its existing narrow same-provider auth correction
remain; Gemini 3.8 receives no incompatible temperature setting. Groq/Cloudflare
use low reasoning; NVIDIA disables thinking using documented template parameters.
OpenRouter remains on the existing compatible adapter with free-model negotiation.
Cloudflare's Qwen template accepts one initial system message: the compatible
adapter joins the two leading instruction/context messages without losing content
or changing history. Other providers' message arrays remain unchanged.

## Fallback And Privacy

One technical predicate permits only HTTP 408/429/5xx, bounded timeout, recognized
network errors, and documented provider technical equivalents. Cloudflare embedded
error envelopes are mapped before classification (including timeout/capacity/free
allocation exhaustion). Unknown-model/auth/input equivalents are terminal.
HTTP 400/401/402/403/404/422, bad schema, empty/malformed/poor/refused answers and
programming errors do NOT switch provider or activate technical cooldown.
The narrow existing Google auth-format correction is not cross-provider fallback.

Sensitivity is derived after canonical profile, memory and conversation history
load. Explicit `sensitive`, clinical profile data, pregnancy/lifecycle/period history,
allergies, recognized clinical text or unclassified images restrict the route.
Client `normal` cannot downgrade recognized canonical clinical context. The hook
is conservative and heuristic, not exhaustive clinical classification, consent
management, a DPA, or a compliance guarantee. A route with no approved provider
fails honestly; photo analysis retains existing manual-review recovery.

Routing events expose only capability, sensitivity, provider, registered model,
event and reason. No keys/base64/prompts/medical text/upstream content are logged.
Unknown model strings and raw provider messages are excluded from health telemetry.
Production raw AI debug logs remain prohibited by existing config validation.

## Verification Before Key Activation (2026-11-09)

Targeted coverage includes full text and vision chains, technical-only failure,
optional bootstrap/secret files, unknown models, unsupported-capability preflight,
Cloudflare error mapping/JSON, NVIDIA image payload/prompt JSON, shared cooldown,
safe telemetry, sensitivity and dynamic-router exclusion. Existing backend-agent,
Telegram, controller, memory and action-confirmation tests remain in the full gate.

Live synthetic results on the current implementation, without any DB or real user
profile/history/image:

| Check | Result |
| --- | --- |
| Google text generation | HTTP 503; generation not accepted |
| Google vision JSON | existing 18-second deadline; no accepted JSON |
| Groq text | HTTP 200, nonempty generation accepted |
| NVIDIA vision | not tested: credentials missing |
| Cloudflare text/vision | not tested: credentials missing |
| OpenRouter direct text | HTTP 200 envelope, no accepted text; not marked working |
| OpenRouter vision JSON | HTTP 200, expected green-image JSON validated |
| Full text route | Google 503 -> Groq 200; accepted reply |
| Full vision/shared health | Google timeout -> OpenRouter 200; expected JSON validated |

Model existence, authentication, generation and valid structured/vision output
are distinct checks. An HTTP 200 envelope alone is not accepted generation. The
model IDs were checked against official docs; NVIDIA/Cloudflare authentication and
generation remain unverified until credentials are added. Live quota/capacity can
change and a future model pool may return a terminal unusable answer.

Raw content-free evidence is in ignored `logs/ai-capability-smoke-2026-11-09.jsonl`.
Full quality evidence is in ignored `logs/quality-ai-capabilities-2026-11-09.log`.
The current final gate and activation evidence supersede those earlier smoke results.

## Owner Key Activation (2026-11-10)

All five provider credential sets are now present in the ignored local env and
recognized by config. The owner supplied the new keys; none were created, printed,
renamed or committed by the agent. Production environment values were not changed.

Actual Cloudflare chat initially returned HTTP 400 / code 8007 with
`System message must be at the beginning.` The existing chat prompt deliberately
contains two initial system messages. Model metadata now declares the single-system
constraint; the shared adapter joins only the leading text instructions, preserves
all safety/context/history, and does not modify other providers. Five regression
tests cover retention, immutability and malformed instructions. This is request
normalization BEFORE transport, not a retry or fallback on HTTP 400.

Final live acceptance, using synthetic data only:

| Provider / Flow | Result |
| --- | --- |
| Google text / vision | 503 / bounded timeout; no accepted generation |
| Groq text + text JSON | accepted |
| NVIDIA vision JSON + document extraction | accepted |
| Cloudflare chat + text JSON + vision JSON + document extraction | accepted after normalization |
| OpenRouter chat + text JSON + vision JSON + document extraction | accepted |
| Existing text route | Google 503 -> Groq accepted |
| Existing vision/shared-health route | Google cooldown -> NVIDIA accepted |

The final image smoke did not disclose the expected color in the prompt. The
additional artificial-document smoke printed two fields onto a generated image;
NVIDIA/Cloudflare/OpenRouter extracted and matched both values without the values
being supplied in the question. JSON is parsed and checked, not accepted by HTTP
status alone. No real health/pregnancy/lab content was sent.

HTTP acceptance used the authorized QA identity only inside a NEW temporary SQLite,
with a synthetic `Local QA fixture` profile, separate ports and no Mongo/Postgres,
real Telegram/email sending or product lookup. Verified login, five-provider public
status without privileged diagnostics, canonical profile/memory, real model reply,
backend conversation history, review-only synthetic photo/no automatic meal save,
and an agent water command with a backend-confirmed receipt and persisted 300 ml.
The temporary QA server is stopped after verification. Real Telegram transport and
production deployment are not claimed; their existing handlers/contracts are tested
in the full automated suite and still use the same AI service.

Final checks:

- `npm run quality`: PASS, including lint, build, bundle/SEO, all tests, dependency,
  security, cycle, dead-code, architecture and contract audits.
- 232 test files / 1608 tests passed; 177 contract checks; 19 SEO checks.
- 0 production dependency vulnerabilities; no dependency cycles/architecture violations.
- Large lazy Three.js chunk remains an explicitly accepted pre-existing bundle item.
- `npm run server:check`: valid configuration, no production DB connection made.
- Retired model ID scan and `git diff --check`: clean.

Ignored current evidence:

- `logs/quality-ai-capabilities-final-2026-11-10.log`.
- `logs/ai-capability-smoke-final-2026-11-10.jsonl`.
- `logs/ai-capability-extraction-smoke-2026-11-10.jsonl`.
- `logs/ai-capability-http-smoke-2026-11-10.jsonl`.
- `logs/ai-capability-agent-http-smoke-2026-11-10.jsonl`.

Remaining operational limitation: Google primary is configured correctly but its
live capacity/timeout prevents acceptance at this check. Technical fallback works;
this report does not mislabel Google generation as healthy or silently replace
the user-selected primary/model. Billing limits and provider privacy terms remain
owner-controlled, and no perpetual-free production guarantee is asserted.

## Files And Boundaries

Runtime/config changed in this stage:

- `server/lib/aiProviderRegistry.mjs` (new central registry/resolver).
- `server/config.mjs` (optional credentials, official endpoints, default metadata).
- `server/services/ai/ai.shared.mjs` (shared health/sensitivity/error mapping).
- `server/services/ai/ai.service.mjs` (existing loop selects eligible candidates).
- `server/services/ai/providers/openaiCompatible.provider.mjs` (shared request transport).
- `server/services/photo/visionAnalysis.mjs` (existing loop uses shared routing).
- `server/services/photoAnalysisService.mjs` (food profile sensitivity).
- `server/services/telegramPhotoIntakeService.mjs` (unknown image sensitivity).

Tests/guards: `server/config.test.mjs`, `server/environmentExamples.test.mjs`,
`server/services/ai/providerRouting.test.mjs`, `server/services/ai/ai.service.test.mjs`,
`server/services/photo/visionAnalysis.test.mjs`,
`server/services/photoAnalysisService.test.mjs`,
`server/scripts/audit-smart-nutrition-contracts.mjs`.

Config/docs: `render.env.example`, ignored `.env`, `docs/AI_INTEGRATION_SETUP.md`,
`docs/AI_READY_TO_USE.md`, `docs/AI_SETUP_CHEATSHEET.md`, `docs/ENV_SETUP_GUIDE.md`,
`docs/PRODUCTION_RUNBOOK.md`, this record. Existing earlier migration changes to
`server/services/ai/providers/googleNative.provider.mjs`,
`server/services/ai/ai.shared.test.mjs` and
`server/controllers/ai.controller.test.mjs` remain intact.

The read-only ignored `.codex` knowledge layer was not edited; this record documents
the accepted routing contract for future synchronization. No frontend, persistence,
medical business logic, backend-agent, auth, or unrelated product changes were made.
No new dependencies. Existing explicit paid OpenAI legacy support is preserved,
but `OPENAI_API_KEY` is not consumed and no direct paid provider has been added or
enabled. Active source/config/docs contain none of the three requested retired
model IDs (excluding historical Git diff/ignored old QA evidence).

## Limits Before Release

This is a local routing/configuration milestone, not whole-product release approval.
Local new-provider live smokes have passed with owner-supplied keys. Owner must
review account quotas/spend/data terms and separately deploy/configure/restart the
production backend when ready. No browser,
mobile, real Telegram delivery or production deployment acceptance is claimed here.
No automatic provider-native action execution or separate FAST lane is implemented.

Free model naming does not guarantee free production usage. NVIDIA exposes a free
prototype endpoint; Cloudflare has a limited daily free allocation and paid accounts
can be billed beyond it. Account-level limits/billing settings are not modified.
Google Free Tier data-use conditions require review for health/pregnancy content.

## Official References

- [NVIDIA endpoint and model example](https://build.nvidia.com/nvidia/nemotron-3.5-super-vl-120b-a12b).
- [NVIDIA hosted API model reference](https://docs.api.nvidia.com/nim/reference/nvidia-nemotron-3_5-super-vl-120b-a12b).
- [Cloudflare model capabilities/schema](https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/).
- [Cloudflare compatible endpoint](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/).
- [Cloudflare error equivalents](https://developers.cloudflare.com/workers-ai/platform/errors/).
- [Cloudflare free allocation/billing](https://developers.cloudflare.com/workers-ai/platform/pricing/).
- [OpenRouter free capability negotiation](https://openrouter.ai/docs/guides/routing/routers/free-router).
- [Gemini migration](https://ai.google.dev/gemini-api/docs/latest-model).
- [Google pricing/data use](https://ai.google.dev/gemini-api/docs/pricing).
- [Groq GPT-OSS model capabilities](https://console.groq.com/docs/model/openai/gpt-oss-120b).
