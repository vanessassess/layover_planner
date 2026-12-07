/* Hybrid ranker, part 1: scoring. Runs in the Vercel function with no model loaded: item and interest embeddings
   are computed offline by scripts/embed.ts (a local sentence-embedding model) and shipped as JSON / stored in the DB.
   At request time this is plain vector math, so it is fast, cheap and deterministic. */
import type { Activity, Interest } from '@/data/catalog';
import embeddings from '@/data/embeddings.json';

export const RANKER_VERSION = 'v1-overlap+emb+stats';

type EmbeddingFile = { model: string; items: Record<string, number[]>; interests: Record<string, number[]> };
const EMB = embeddings as EmbeddingFile;

export type ItemStat = { itemId: string; bonus: number };

export const WEIGHTS = {
  overlap: 1.0, // each matching interest tag
  similarity: 2.0, // cosine between the user's interests and the item description, roughly 0..1
  learned: 1.0, // feedback-driven bonus in [-1, 1]
};

const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);
const norm = (a: number[]) => Math.sqrt(dot(a, a));
export const cosine = (a: number[], b: number[]) => {
  const n = norm(a) * norm(b);
  return n ? dot(a, b) / n : 0;
};

function userVector(interests: Interest[]): number[] | null {
  const vecs = interests.map((i) => EMB.interests[i]).filter(Boolean);
  if (!vecs.length) return null;
  return vecs[0].map((_, k) => vecs.reduce((s, v) => s + v[k], 0) / vecs.length);
}

/** Returns a scoring function for timeModel.pickActivities. Every part degrades gracefully when data is missing. */
export function makeRanker(interests: Interest[], stats: ItemStat[] = []) {
  const u = userVector(interests);
  const bonus = new Map(stats.map((s) => [s.itemId, s.bonus]));
  return (a: Activity) => {
    const overlap = a.tags.filter((t) => interests.includes(t)).length;
    const v = EMB.items[a.id];
    const sim = u && v ? Math.max(0, cosine(u, v)) : 0;
    return WEIGHTS.overlap * overlap + WEIGHTS.similarity * sim + WEIGHTS.learned * (bonus.get(a.id) ?? 0);
  };
}
