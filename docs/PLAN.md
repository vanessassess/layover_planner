# GateAway roadmap

Decisions (December 2026): Vercel + Next.js, Neon Postgres, anonymous plans identified by plan id, Amsterdam only in v1, and a hybrid recommender (an embedding model run locally offline, plus a small open LLM: Ollama in development, a hosted endpoint for the same model in production). The time model stays rule-based: the models only rank and word suggestions, and never change times.

## Done in this phase (backend foundation)
- [x] Next.js app scaffold. The prototype is served unchanged at `/prototype.html`.
- [x] Time model ported to TypeScript with unit tests
- [x] Schiphol Flight API client (OAuth, token cache, response cache, mock mode) and `/api/flights`
- [x] Database schema and first migration: catalog_items, plans, plan_events, feedback, item_stats
- [x] Plans, events and feedback APIs with input validation and basic rate limiting
- [x] Hybrid recommender: ranking from embeddings and feedback, LLM explanations with a timeout and fallback
- [x] Nightly learning cron

## Next
1. **Connect the services:** create the Vercel project and Neon database, add the Schiphol credentials, run the migration and seed. Check the flight field names against the Schiphol reference in your developer portal (`client.ts` follows the v4 schema, but the docs page could not be read from outside the portal).
2. **Rebuild the screens in React:** Welcome → Flight (real lookup) → About → Choose → Prefs → Results → Live, keeping the prototype's styling. Move the feedback form from browser storage to `/api/feedback`.
3. **Live mode with real flight data:** poll `/api/flights` (or later push) for gate changes, delays and earlier departures. Recompute the plan when the flight changes.
4. **Time corrections from feedback:** use the "steps that were off" answers to adjust step durations (the `need_delta` column is ready).
5. **Admin page:** edit the catalog, read feedback, export CSV. Needs a login (e.g. Vercel password protection or Auth.js for one admin).

## Ideas to make it production-worthy
- **NS (Dutch Railways) API:** real train disruptions and departures between Schiphol and Centraal. This makes the "train disruption" verdict real.
- **GDPR:** a privacy notice, a consent checkbox for email, a retention job that deletes emails after e.g. 12 months, and a way to request deletion by plan id.
- **Opening hours and closures** per activity, so the app never plans a stop at a closed venue.
- **PWA and push notifications** for live mode, so it still works on patchy roaming data.
- **Observability:** Sentry for errors, Vercel Analytics for funnel drop-off between screens.
- **Stronger rate limiting:** Upstash Redis instead of the in-memory limiter.
- **Affiliate tracking:** pass the plan id as `sub_id` in partner links and reconcile with partner reports.
- **Evaluation:** compare ranker versions (`plans.ranker_version`) on skip rate and booking rate before changing weights.
