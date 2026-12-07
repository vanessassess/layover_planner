/* Computes sentence embeddings for the catalog and the interest chips with a small local model
   (all-MiniLM-L6-v2, ~23 MB, runs on CPU via transformers.js; downloaded from Hugging Face on first run).
   Writes src/data/embeddings.json, which ships with the app; scripts/seed.ts also stores them in the database.
   Re-run whenever activities change:  npm run embed */
import { pipeline } from '@huggingface/transformers';
import fs from 'node:fs';
import { ACTIVITIES } from '../src/data/catalog';

const MODEL = 'Xenova/all-MiniLM-L6-v2';

// what each interest chip means, in words the model can match against descriptions
const INTEREST_TEXT: Record<string, string> = {
  museum: 'museums, art, history and culture',
  food: 'food, lunch, local dishes, delis and restaurants',
  cafe: 'cafés, coffee, cake and relaxing with a drink',
  shopping: 'shopping streets, markets, boutiques and small shops',
  sports: 'active things to do, cycling, walking and moving around',
  nature: 'outdoors, water, views, parks and fresh air',
};

async function main() {
  const embed = await pipeline('feature-extraction', MODEL);
  const vec = async (text: string) => {
    const t = await embed(text, { pooling: 'mean', normalize: true });
    return Array.from(t.data as Float32Array).map((x) => Math.round(x * 1e5) / 1e5);
  };
  const items: Record<string, number[]> = {};
  for (const a of ACTIVITIES) items[a.id] = await vec(`${a.name}. ${a.kind}. ${a.about} Good for: ${a.tags.join(', ')}.`);
  const interests: Record<string, number[]> = {};
  for (const [k, t] of Object.entries(INTEREST_TEXT)) interests[k] = await vec(t);
  fs.writeFileSync('src/data/embeddings.json', JSON.stringify({ model: MODEL, items, interests }));
  console.log(`embedded ${Object.keys(items).length} activities and ${Object.keys(interests).length} interests with ${MODEL}`);
}
main();
