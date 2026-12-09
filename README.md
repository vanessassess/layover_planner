# GateAway: layover planner
A web app for travellers with long layovers at Amsterdam Schiphol who want to know whether leaving the airport is worth it.

- **App:** the planner at `/` (React, `src/components/planner/`): Welcome → Flight (live Schiphol lookup) → About you → Choose → Preferences → Your plan → Live (countdown, flight alerts, feedback). The prototype's CSS is reused unchanged in `src/app/globals.css`.
- **Clickable prototype:** `prototype/prototype_index.html`, also served at `/prototype.html`. A single self-contained file with all data simulated, kept as the design reference.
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
| Wording | `scripts/explain.ts`, writes `src/data/reasons.json` | The local model (Ollama `gemma3:4b`) writes one "why this fits you" line per stop and interest ahead of time; the app looks them up, so production calls no model and costs nothing. Review the file after running `npm run explain`: the app shows the lines as they are. |
| Live wording (optional) | `src/lib/reco/llm.ts`, `POST /api/explain` | With `LLM_LIVE=1`, a model behind any OpenAI-compatible API writes fresh lines per plan instead. Falls back to the stored lines. |
| Learning | `GET /api/cron/learn`, nightly via `vercel.json` | Recomputes `item_stats` from plans and events. |
| GateAway pass | `GET /api/plans/:id/pass?item=`, `/p/:token`, `POST /api/pass/redeem` | A QR per plan and partner venue, shown from the plan and in live mode. Staff scan it with their phone camera: the page says whether it is valid, and "Give discount" stores a `pass_redeemed` event (once per plan and venue). Those events are the count partners pay commission on; they show on `/admin`. The link is signed (see `PASS_SECRET`), so it can't be changed to another venue, plan or day, and it runs out 2 h after boarding. |
| Insights | `/admin`, `GET /api/admin/export?table=feedback\|plans\|events` | Password-protected overview of plans, live-mode use, feedback per mode, comments, stops and the travellers happy to chat, plus CSV downloads. Off unless `ADMIN_PASSWORD` is set. |

## Local development

```bash
npm install
ollama pull gemma3:4b          # once; skip if already installed
npm run dev                    # http://localhost:3000
```

Settings go in `.env.local` (ignored by git). Fill in what you have: without them the app runs in mock mode.

| Variable | Purpose |
| --- | --- |
| `PASS_SECRET` | Optional. Signs GateAway pass links (at least 16 characters, `openssl rand -hex 32`). Without it the key is derived from `CRON_SECRET` or `ADMIN_PASSWORD`, so the pass works with no extra setting. Changing the secret in use voids every pass already shown. |
| `ADMIN_PASSWORD` | Turns on `/admin` (insights and CSV export). At least 12 characters; the browser asks for it, any user name works. Generate one with `openssl rand -hex 16`. |
| `SCHIPHOL_CLIENT_ID`, `SCHIPHOL_CLIENT_SECRET` | Schiphol Flight API (developer.schiphol.nl → My Applications). Without them `/api/flights` returns a mock KL 0691. |
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | Neon Postgres: pooled and direct connection strings. Without them plans are not saved. |
| `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` | Model endpoint for `npm run explain` and for live wording. Defaults: `http://localhost:11434/v1` and `gemma3:4b` (Ollama). Any OpenAI-compatible host works, e.g. `https://openrouter.ai/api/v1` with `google/gemma-3-4b-it`. |
| `LLM_LIVE=1` | Optional: write lines live per plan instead of using `src/data/reasons.json`. Off by default, so no model is called at runtime. |
| `CRON_SECRET` | Any long random string; protects `/api/cron/learn`. |

With a database:

```bash
npm run db:migrate   # applies drizzle/*.sql to DATABASE_URL_UNPOOLED
npm run embed        # optional: computes activity embeddings (downloads the model on first run)
npm run explain      # optional: writes missing "why this fits you" lines with Ollama (--all rewrites them)
npm run db:seed      # loads the catalog into the database
```

Checks: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.

## Airside places

`src/data/catalog.json` lists real places after security at Schiphol: restaurants, cafés, lounges, quiet spots and showers. Each one has its area (lounge or pier), opening hours and the page its facts came from (`src`); `checked` is the date they were last compared with schiphol.nl. Facts the source doesn't give (prices, power outlets) are left out, and waiting times are our estimates. Schiphol's site blocks automated fetching, so updates are done by hand in a browser.

The planner only suggests places on the side of passport control the connecting flight leaves from (Lounge 1, B, C, D59-87 and M are Schengen; Lounges 2 and 3, D1-57, E, F, G and H are not), only while they are open, and estimates walking times to the actual gate (`src/lib/airside.ts`). GateAway pass discounts: give a venue `"pass": 10` (percent). For the prototype every venue has an example 10 % deal, shown the same in every environment; set each venue's real percentage once partners sign, or remove `pass` where there is no deal. Booking links carry the `ref=gateaway` referral tag and the commission note.

After changing the catalog, run `npm run db:seed` (and the production seed, step 4 below): it also switches off places that were removed.

## Deploying to Vercel

1. Import the GitHub repo in Vercel. The framework (Next.js) is detected automatically.
2. Storage → add **Neon Postgres** from the Marketplace. It sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED` for production and previews.
3. Settings → Environment Variables: `SCHIPHOL_CLIENT_ID`, `SCHIPHOL_CLIENT_SECRET`, `CRON_SECRET` (any long random string) and `ADMIN_PASSWORD` (for `/admin`; the GateAway pass also signs with a key derived from these). No model settings are needed; add `LLM_LIVE=1` plus the `LLM_*` endpoint only if you want live wording.
4. Create the tables in production once, from your machine: put the `main` branch's connection strings in `.env.production.local` (git-ignored), then run `ENV_FILE=.env.production.local npm run db:migrate` and `ENV_FILE=.env.production.local npm run db:seed`. Do the same after every new migration.
5. Push to `main` to deploy to production. Every PR gets a preview URL.
