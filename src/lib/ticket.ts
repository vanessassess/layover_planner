/* Reads flight numbers and the travel date from the text of an airline ticket or booking confirmation.
   Runs in the browser: the PDF never leaves the traveller's phone. The candidates are checked against Schiphol's
   live data afterwards, so a false match (a postcode, a booking code) is simply not found and skipped. */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** flight numbers in the order they appear, as airline code + number without leading zeros: "KL 0588" -> "KL588" */
export function flightNumbers(text: string): string[] {
  const out: string[] = [];
  // a two-character airline code with at least one letter (KL, U2, 5J), an optional space, 1-4 digits; not part of a longer number
  const re = /\b([A-Z]{2}|[A-Z]\d|\d[A-Z])\s?(\d{1,4})\b(?![.:/-]\d)/g;
  for (const m of text.toUpperCase().matchAll(re)) {
    const n = `${m[1]}${parseInt(m[2], 10)}`;
    if (!out.includes(n)) out.push(n);
  }
  return out;
}

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};
const month = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;

/** every date in the text, in order of appearance. Dates without a year (10DEC) get the next such date from `today`. */
export function dates(text: string, today: string): string[] {
  const [ty, tm, td] = today.split('-').map(Number);
  const withYear = (m: number, d: number) => {
    const y = m < tm || (m === tm && d < td) ? ty + 1 : ty;
    return iso(y, m, d);
  };
  const found: { at: number; date: string }[] = [];
  const add = (at: number, d: string | null) => d && found.push({ at, date: d });
  const M = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) add(m.index, iso(+m[1], +m[2], +m[3]));
  for (const m of text.matchAll(/\b(\d{1,2})[./](\d{1,2})[./](\d{4})\b/g)) add(m.index, iso(+m[3], +m[2], +m[1])); // day first, as in Europe
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})\\s?${M}\\s?(\\d{4})?\\b`, 'gi'))) add(m.index, m[3] ? iso(+m[3], month(m[2]), +m[1]) : withYear(month(m[2]), +m[1]));
  for (const m of text.matchAll(new RegExp(`\\b${M}\\s(\\d{1,2})(?:st|nd|rd|th)?,?\\s(\\d{4})\\b`, 'gi'))) add(m.index, iso(+m[3], month(m[1]), +m[2]));
  return [...new Set(found.sort((a, b) => a.at - b.at).map((f) => f.date))];
}

export type TicketGuess = { flights: string[]; dates: string[] };

export const readTicket = (text: string, today: string): TicketGuess => ({ flights: flightNumbers(text), dates: dates(text, today) });

/** the text of every page of a PDF, using Mozilla's PDF reader (loaded only when someone uploads a ticket) */
export async function pdfText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const pages: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, 10); i++) {
    const c = await (await doc.getPage(i)).getTextContent();
    pages.push(c.items.map((x) => ('str' in x ? x.str : '')).join(' '));
  }
  await task.destroy(); // frees the worker and the file's memory
  return pages.join('\n');
}
