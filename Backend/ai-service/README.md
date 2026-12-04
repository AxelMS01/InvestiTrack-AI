# InvestiTrack AI service

Spring AI assistant service using the native Google Gemini Developer API. It validates Keycloak access tokens, forwards the caller's bearer token to project, proposal, document, and reporting services, and stores conversation history and guidance in PostgreSQL.

## Local containers

Create the shared `investitrack` Docker network used by the other backend services, copy `.env.example` to `.env`, set `GEMINI_API_KEY` and a unique `DB_PASSWORD`, then start the service:

```powershell
docker network create investitrack
Copy-Item .env.example .env
docker compose up --build
```

If the shared network already exists, skip `docker network create`.

The service listens on port 8086. `GET /api/v1/ai/health` reports the configured Gemini model; conversation, question, streaming, and source routes are under `/api/v1/ai`.

Spring AI 2.1 preserves Gemini thought signatures across function-call turns. Keep `include-thoughts` enabled in `application.yml` when using Gemini models with tools.

The database schema and InvestiTrack-specific document-upload guidance are initialized automatically. No Ollama container is used.

For document Q&A, configure the confidential Keycloak `ai-service` client credentials in `.env` or a secret manager. Indexing uses a short-lived workload token with `document:index` and `ai:workload`. For source validation, the service exchanges the caller's token for a token with `document:source`, `client_id=ai-service`, the original user subject and the `document-service` audience. The original user token is also forwarded over the internal service network. Document Service validates both signatures, audiences and matching subjects, and resolves the internal account through Identity; no browser-supplied user ID is trusted. The original user token must include `ai-service` as an audience. The isolated workload-only scope supplies the hardcoded workload subject without overriding the delegated subject. Do not place a caller token in `.env`.

Before any document content is sent to Gemini, document-service checks the delegated user's current `AI_SOURCE_READ` permission, availability, indexed state, document version and access version. The AI service repeats that check after reading each content page and before returning an answer or citation. Historical answers and citations are rechecked on read and hidden when their source is no longer available to the caller. Questions scoped to a project or proposal with available documents also require the delegated source-token exchange to establish the authorized citation scope, even when the question does not ask about document text. Missing client credentials therefore block those scoped questions; questions with no document scope can still use the other authorized tools.

## Secrets and local setup

`.env` is local-only and ignored by Git. Keep the Gemini key, database password, and confidential Keycloak client secret there or inject them through your deployment secret manager. Commit only `.env.example` with blank secret values. Never commit a real key/token, paste it into chat, or use a personal Keycloak user's access token as a service credential. If a secret is exposed, revoke/rotate it immediately.
