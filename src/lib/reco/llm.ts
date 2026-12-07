/* Hybrid ranker, part 2: wording. A small open model writes one "why this fits you" line per stop.
   It speaks the OpenAI-compatible chat API, so the same code talks to:
   - Ollama on your machine in development:  LLM_BASE_URL=http://localhost:11434/v1  LLM_MODEL=gemma3:4b
   - a hosted endpoint for the same open model in production (OpenRouter, Together, Groq ...): set LLM_BASE_URL,
     LLM_MODEL and LLM_API_KEY in Vercel.
   The model never sees or decides times: the time model already fixed the plan. If it is slow, down or returns
   junk, the catalog's own description is used, so a plan never waits on it. */
import 'server-only';
import type { Activity, Interest } from '@/data/catalog';

const BASE = process.env.LLM_BASE_URL ?? 'http://localhost:11434/v1';
const MODEL = process.env.LLM_MODEL ?? 'gemma3:4b';
const TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS ?? 15000);

export const llmEnabled = () => process.env.LLM_DISABLED !== '1';

/** a usable line: one short sentence, no numbers (so no invented times or prices; "17th century" is fine) */
export function acceptLine(text: string): string | null {
  const t = text.trim().replace(/^["'\s]+|["'\s]+$/g, '');
  if (t.length < 15 || t.length > 180 || /\n/.test(t)) return null;
  if (/\d/.test(t.replace(/\b\d{1,2}(st|nd|rd|th) century\b/gi, ''))) return null;
  return t;
}

async function explainOne(a: Activity, ctx: { interests: Interest[]; access: boolean }): Promise<string | null> {
  // one small request per stop: small models follow a single, plain-text task far more reliably than a JSON batch
  const prompt = [
    'Write one short, friendly sentence (max 20 words) on why this stop suits a traveller on a layover in Amsterdam.',
    `Their interests: ${ctx.interests.join(', ') || 'none given'}.${ctx.access ? ' They need step-free routes.' : ''}`,
    'Use only the facts below. Never mention times, durations, prices or opening hours. Answer with the sentence only.',
    `Stop: ${a.name}. ${a.about} Good for: ${a.tags.join(', ')}.`,
  ].join('\n');
  const res = await fetch(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(process.env.LLM_API_KEY ? { Authorization: `Bearer ${process.env.LLM_API_KEY}` } : {}),
    },
    body: JSON.stringify({ model: MODEL, temperature: 0.4, max_tokens: 80, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`LLM ${res.status}`);
  const j = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return acceptLine(j.choices?.[0]?.message?.content ?? '');
}

export async function explainPicks(acts: Activity[], ctx: { interests: Interest[]; access: boolean }): Promise<Record<string, string>> {
  if (!llmEnabled()) return Object.fromEntries(acts.map((a) => [a.id, a.kind]));
  const lines = await Promise.allSettled(acts.map((a) => explainOne(a, ctx)));
  return Object.fromEntries(
    acts.map((a, i) => {
      const r = lines[i];
      if (r.status === 'rejected') console.warn('explainPicks fallback:', a.id, (r.reason as Error).message);
      return [a.id, (r.status === 'fulfilled' && r.value) || a.kind];
    }),
  );
}
