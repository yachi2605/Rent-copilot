# AI provider configuration (server only)

The existing service functions and HTTP responses are unchanged. `AI_PRIMARY_PROVIDER`
defaults to `openai` so existing deployments keep their current provider. After mocked
and local acceptance testing, set it to `groq` and explicitly enable Groq. OpenAI is
never used as a fallback even if listed in `AI_FALLBACK_PROVIDERS`. Each eligible
provider gets at most one attempt. Each attempt consumes a quota reservation before
the outbound call. A failed quota reservation stops dispatch.

| Provider | Model | Document prompt ceiling | Selection |
| --- | --- | ---: | --- |
| OpenAI | `OPENAI_MODEL`, default `gpt-4o-mini` | 64,000 UTF-8 bytes | Primary only |
| Groq | `openai/gpt-oss-20b` | 64,000 UTF-8 bytes | Primary or explicit fallback, if enabled; private documents require separate approval |
| Cloudflare | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` | 12,000 UTF-8 bytes | Explicit fallback after exact model and privacy approval |

Oversized prompts are rejected for a provider, never truncated. Model output is
limited to 2,500 tokens. All structured responses are validated with the existing
Pydantic result models. Schema errors, timeouts, rate limits, and transient server
errors can move to the next eligible provider. Authentication, request validation,
and quota-service errors do not trigger fallback. If none succeeds, the route returns
a generic 503 without model output or document content.

Required existing server variables: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` and
`OPENAI_API_KEY` when OpenAI is primary. To test Groq as primary, set
`AI_PRIMARY_PROVIDER=groq`, `AI_GROQ_ENABLED=true`, `GROQ_API_KEY`,
`GROQ_MODEL=openai/gpt-oss-20b`; set `AI_GROQ_PRIVATE_DOCS_APPROVED=true` only
after reviewing the account's data controls and approving lease transmission.
For Cloudflare fallback, set `AI_FALLBACK_PROVIDERS=cloudflare`,
`AI_CLOUDFLARE_FALLBACK_ENABLED=true`, `CLOUDFLARE_ACCOUNT_ID`,
`AI_CLOUDFLARE_PRIVACY_APPROVED=true`,
`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_AI_MODEL=@cf/meta/llama-3.3-70b-instruct-fp8-fast`,
and `AI_CLOUDFLARE_APPROVED_MODEL` to that exact model. Set
`AI_CLOUDFLARE_PRIVATE_DOCS_APPROVED=true` only after approving its privacy settings.
All flags default to disabled. Keys belong in server environment variables, never
`NEXT_PUBLIC_` variables.

The backend now reserves guest, authenticated, feature, and global usage in one
Supabase transaction before model work. Fallback attempts reserve another unit.
The versioned migration `database/migrations/20261225_pass8_authorization_shared_quotas.sql`
must be reviewed and applied before this backend is started outside the disposable
local stack. Without the RPC, AI requests fail closed with 503. All workers must
share the same `AI_GUEST_SESSION_SECRET` and quota limit settings. A new guest
session can start by clearing cookies, so the global budget remains an essential
abuse safeguard. The older `increment_api_usage` RPC is restricted to service role.

Official documentation reviewed December 25, 2026:

- [OpenAI GPT-4o mini model and 128K context](https://developers.openai.com/api/docs/models/gpt-4o-mini)
- [Groq GPT-OSS 20B model and 131K context](https://console.groq.com/docs/model/openai/gpt-oss-20b)
- [Groq structured outputs](https://console.groq.com/docs/structured-outputs)
- [Groq limits and free tier](https://console.groq.com/docs/rate-limits)
- [Groq data controls](https://console.groq.com/docs/your-data)
- [Cloudflare model, 24K context and zero data retention](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/)
- [Cloudflare JSON mode](https://developers.cloudflare.com/workers-ai/features/json-mode/)
- [Cloudflare data use](https://developers.cloudflare.com/workers-ai/platform/data-usage/)
