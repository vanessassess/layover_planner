/* Writes the "why this fits you" lines ahead of time with your local model, so production calls no model at all.
   One line per stop and matching interest, plus a general line. Output: src/data/reasons.json, which ships with
   the app. Read it before committing and edit any line you don't like: the app shows them as they are.
   Needs Ollama running (default model gemma3:4b; set LLM_BASE_URL / LLM_MODEL to use another).
   npm run explain            only writes missing lines
   npm run explain -- --all   rewrites every line */
import fs from 'node:fs';
import { ACTIVITIES } from '../src/data/catalog';
import type { Interest } from '../src/data/catalog';
import { acceptLine, chat, reasonPrompt } from '../src/lib/reco/prompt';
import type { ReasonFile } from '../src/lib/reco/reasons';

const OUT = 'src/data/reasons.json';
const BASE = process.env.LLM_BASE_URL ?? 'http://localhost:11434/v1';
const MODEL = process.env.LLM_MODEL ?? 'gemma3:4b';
const ALL = process.argv.includes('--all');

async function line(prompt: string): Promise<string | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    // a little more variety on retries, in case the first answer broke the rules (numbers, too long ...)
    const t = acceptLine(await chat({ baseUrl: BASE, model: MODEL, prompt, timeoutMs: 60_000, temperature: 0.3 + attempt * 0.2 }));
    if (t) return t;
  }
  return null;
}

async function main() {
  const file: ReasonFile = fs.existsSync(OUT) && !ALL ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { model: MODEL, generatedAt: '', items: {} };
  let written = 0;
  const failed: string[] = [];
  for (const a of ACTIVITIES) {
    const lines = (file.items[a.id] ??= {});
    const keys: (Interest | 'general')[] = [...a.tags, 'general'];
    for (const k of keys) {
      if (lines[k]) continue;
      const t = await line(reasonPrompt(a, k === 'general' ? [] : [k]));
      if (t) {
        lines[k] = t;
        written++;
        console.log(`${a.id.padEnd(8)} ${k.padEnd(8)} ${t}`);
      } else failed.push(`${a.id}/${k}`);
    }
  }
  file.model = MODEL;
  file.generatedAt = new Date().toISOString();
  fs.writeFileSync(OUT, JSON.stringify(file, null, 2) + '\n');
  console.log(`\nwrote ${written} lines to ${OUT}${failed.length ? `; no usable answer for ${failed.join(', ')} (catalog text is used there)` : ''}`);
}
main();
