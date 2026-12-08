/* Shared by the live model path (llm.ts, server only) and the offline scripts (scripts/explain.ts, scripts/embed.ts).
   No server-only import here, so the scripts can use it too. */
import type { Activity, Interest } from '@/data/catalog';

/** what each interest chip means, in words a model can work with */
export const INTEREST_TEXT: Record<Interest, string> = {
  museum: 'museums, art, history and culture',
  food: 'food, lunch, local dishes, delis and restaurants',
  cafe: 'cafés, coffee, cake and relaxing with a drink',
  shopping: 'shopping streets, markets, boutiques and small shops',
  sports: 'active things to do, cycling, walking and moving around',
  nature: 'outdoors, water, views, parks and fresh air',
};

/** a usable line: one short sentence, no numbers (so no invented times or prices; "17th century" is fine) */
export function acceptLine(text: string): string | null {
  const t = text.trim().replace(/^["'\s]+|["'\s]+$/g, '');
  if (t.length < 15 || t.length > 180 || /\n/.test(t)) return null;
  if (/\d/.test(t.replace(/\b\d{1,2}(st|nd|rd|th) century\b/gi, ''))) return null;
  return t;
}

/** one stop, one sentence: small models follow a single plain-text task far more reliably than a JSON batch */
export function reasonPrompt(a: Activity, interests: Interest[], access = false) {
  const likes = interests.length ? interests.map((i) => INTEREST_TEXT[i]).join('; ') : 'no particular interests given';
  return [
    'Write one short, friendly sentence (max 20 words) on why this stop suits a traveller on a layover in Amsterdam.',
    `The traveller likes: ${likes}.${access ? ' They need step-free routes.' : ''}`,
    'Use only the facts below. Never mention times, durations, prices or opening hours. Answer with the sentence only.',
    `Stop: ${a.name}. ${a.about} Good for: ${a.tags.join(', ')}.`,
  ].join('\n');
}

/** one call to any OpenAI-compatible chat endpoint (Ollama, OpenRouter, Groq ...) */
export async function chat(opts: { baseUrl: string; model: string; apiKey?: string; prompt: string; timeoutMs: number; temperature?: number }) {
  const res = await fetch(`${opts.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(opts.apiKey ? { Authorization: `Bearer ${opts.apiKey}` } : {}) },
    body: JSON.stringify({ model: opts.model, temperature: opts.temperature ?? 0.4, max_tokens: 80, messages: [{ role: 'user', content: opts.prompt }] }),
    signal: AbortSignal.timeout(opts.timeoutMs),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`LLM ${res.status}`);
  const j = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  return j.choices?.[0]?.message?.content ?? '';
}
