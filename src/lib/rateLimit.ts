/* Best-effort per-IP rate limit, per warm function instance. Good enough to stop a runaway client from burning
   the Schiphol quota or LLM budget; swap for Upstash Ratelimit (Vercel Marketplace) once traffic is real. */
import type { NextRequest } from 'next/server';

const hits = new Map<string, number[]>();

export function rateLimit(req: NextRequest, bucket: string, perMinute: number): Response | null {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 10_000) hits.clear();
  return recent.length > perMinute ? Response.json({ error: 'too many requests' }, { status: 429, headers: { 'Retry-After': '60' } }) : null;
}
