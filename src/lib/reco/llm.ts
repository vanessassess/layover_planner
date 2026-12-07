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
const TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS ?? 6000);

export const llmEnabled = () => process.env.LLM_DISABLED !== '1';

export async function explainPicks(acts: Activity[], ctx: { interests: Interest[]; cityMinutes: number; access: boolean }): Promise<Record<string, string>> {
  const fallback = Object.fromEntries(acts.map((a) => [a.id, a.kind]));
  if (!llmEnabled() || !acts.length) return fallback;

  const facts = acts.map((a) => ({ id: a.id, name: a.name, about: a.about, tags: a.tags }));
  const prompt = [
    'You write short, friendly reasons why each stop suits a traveller on a layover in Amsterdam.',
    `Traveller interests: ${ctx.interests.join(', ') || 'none given'}.` + (ctx.access ? ' They need step-free routes.' : ''),
    'Rules: one sentence per stop, max 20 words, plain English, use only the facts given,',
    'never mention times, durations, prices, opening hours or anything not in the facts.',
    'Answer only with JSON: {"<id>": "<sentence>", ...}',
    'Stops:',
    JSON.stringify(facts),
  ].join('\n');

  try {
    const res = await fetch(`${BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.LLM_API_KEY ? { Authorization: `Bearer ${process.env.LLM_API_KEY}` } : {}),
      },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.4,
        max_tokens: 400,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`LLM ${res.status}`);
    const j = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = j.choices?.[0]?.message?.content ?? '';
    const parsed = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as Record<string, unknown>;
    const out = { ...fallback };
    for (const a of acts) {
      const s = parsed[a.id];
      // keep only short plain sentences without digits (no invented times or prices)
      if (typeof s === 'string' && s.length > 10 && s.length < 200 && !/\d/.test(s)) out[a.id] = s.trim();
    }
    return out;
  } catch (e) {
    console.warn('explainPicks fallback:', (e as Error).message);
    return fallback;
  }
}
