# GateAway: layover planner
A web app for travellers with long layovers at Amsterdam Schiphol who want to know whether leaving the airport is worth it.

- **App:** the planner at `/` (React, `src/components/planner/`): Welcome → Flight (live Schiphol lookup) → About you → Choose → Preferences → Your plan. The prototype's CSS is reused unchanged in `src/app/globals.css`.
- **Clickable prototype:** `prototype/prototype_index.html`, also served at `/prototype.html`. A single self-contained file with all data simulated. It stays the design reference for screens not rebuilt yet (live mode, feedback).
- **Stack:** Next.js (App Router, TypeScript) on Vercel, Postgres on Neon (Drizzle ORM), Schiphol Public Flight API, and a hybrid recommender. The roadmap is in [docs/PLAN.md](docs/PLAN.md).

## How it fits together

| Part | Where | Notes |
| --- | --- | --- |
| Time model | `src/lib/plan/timeModel.ts` | Port of the prototype's `plan()`. Rule-based and unit-tested. Decides the verdict and every time. Runs on the server and in the browser (instant +/- and swaps), with the server's ranking scores. |
| Flight data | `src/lib/schiphol/client.ts`, `GET /api/flights` | OAuth client credentials. The token and responses are cached. Returns a mock KL 0691 flight until credentials are set. |
| Plans | `POST /api/plans`, `GET /api/plans/:id` | Runs the time model and the recommender, then stores the plan under its `GA-XXXXXX` id. |
| Live signals | `POST /api/plans/:id/events` | skip, extend, swap, missed ride, booking click, flight change, arrived at gate |
| Feedback | `POST /api/feedback` | The post-layover form. Email is stored only with consent. |
| Ranking | `src/lib/reco/ranker.ts` | Interest overlap, embedding similarity and a learned bonus. No model runs at request time. |
| Embeddings | `scripts/embed.ts`, writes `src/data/embeddings.json` | Local all-MiniLM-L6-v2 model (about 23 MB). Re-run when the catalog changes. |
| Wording | `src/lib/reco/llm.ts`, `POST /api/explain` | Small open model behind any OpenAI-compatible API (Ollama locally, a hosted endpoint in production), one short request per stop. Loaded after the plan is shown; falls back to catalog text. |
| Learning | `GET /api/cron/learn`, nightly via `vercel.json` | Recomputes `item_stats` from plans and events. |

## Local development

```bash
npm install
ollama pull gemma3:4b          # once; skip if already installed
npm run dev                    # http://localhost:3000
```

Settings go in `.env.local` (ignored by git). Fill in what you have: without them the app runs in mock mode.

| Variable | Purpose |
| --- | --- |
| `SCHIPHOL_CLIENT_ID`, `SCHIPHOL_CLIENT_SECRET` | Schiphol Flight API (developer.schiphol.nl → My Applications). Without them `/api/flights` returns a mock KL 0691. |
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | Neon Postgres: pooled and direct connection strings. Without them plans are not saved. |
| `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` | Any OpenAI-compatible endpoint. Defaults: `http://localhost:11434/v1` and `gemma3:4b` (Ollama). In production, e.g. `https://openrouter.ai/api/v1` with `google/gemma-3-4b-it`. |
| `LLM_DISABLED=1` | Skip the model and use catalog descriptions. |
| `CRON_SECRET` | Any long random string; protects `/api/cron/learn`. |

With a database:

```bash
npm run db:migrate   # applies drizzle/*.sql to DATABASE_URL_UNPOOLED
npm run embed        # optional: computes activity embeddings (downloads the model on first run)
npm run db:seed      # loads the catalog into the database
```

Checks: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.

## Deploying to Vercel

1. Import the GitHub repo in Vercel. The framework (Next.js) is detected automatically.
2. Storage → add **Neon Postgres** from the Marketplace. It sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED` for production and previews.
3. Settings → Environment Variables: `SCHIPHOL_CLIENT_ID`, `SCHIPHOL_CLIENT_SECRET`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` and `CRON_SECRET` (any long random string).
4. Create the tables in production once, from your machine: put the `main` branch's connection strings in `.env.production.local` (git-ignored), then run `ENV_FILE=.env.production.local npm run db:migrate` and `ENV_FILE=.env.production.local npm run db:seed`. Do the same after every new migration.
5. Push to `main` to deploy to production. Every PR gets a preview URL.
