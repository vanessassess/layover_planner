/* Live wording (optional). By default the app uses the lines written ahead of time by scripts/explain.ts
   (src/data/reasons.json), so production calls no model. Set LLM_LIVE=1 to have a model write a fresh line per
   stop instead, through any OpenAI-compatible endpoint:
   - Ollama on your machine:  LLM_BASE_URL=http://localhost:11434/v1  LLM_MODEL=gemma3:4b
   - a hosted endpoint for the same open model (OpenRouter, Groq ...): also set LLM_API_KEY.
   The model never sees or decides times. If it is slow, down or returns junk, the stored line is used. */
import 'server-only';
import type { Activity, Interest } from '@/data/catalog';
import { acceptLine, chat, reasonPrompt } from './prompt';
import { reasonFor } from './reasons';

export { acceptLine };

const BASE = process.env.LLM_BASE_URL ?? 'http://localhost:11434/v1';
const MODEL = process.env.LLM_MODEL ?? 'gemma3:4b';
const TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS ?? 15000);

export const llmLive = () => process.env.LLM_LIVE === '1';

export async function explainPicks(acts: Activity[], ctx: { interests: Interest[]; access: boolean }): Promise<Record<string, string>> {
  const stored = (a: Activity) => reasonFor(a, ctx.interests);
  if (!llmLive()) return Object.fromEntries(acts.map((a) => [a.id, stored(a)]));
  const lines = await Promise.allSettled(
    acts.map(async (a) =>
      acceptLine(await chat({ baseUrl: BASE, model: MODEL, apiKey: process.env.LLM_API_KEY, prompt: reasonPrompt(a, ctx.interests, ctx.access), timeoutMs: TIMEOUT_MS })),
    ),
  );
  return Object.fromEntries(
    acts.map((a, i) => {
      const r = lines[i];
      if (r.status === 'rejected') console.warn('explainPicks fallback:', a.id, (r.reason as Error).message);
      return [a.id, (r.status === 'fulfilled' && r.value) || stored(a)];
    }),
  );
}
