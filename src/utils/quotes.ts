import quoteData from '../../shared/quotes.json' with { type: 'json' };

export type Quote = readonly [text: string, author: string];

/** The canonical collection shared by the web app and Android offline fallback. */
export const quotes: readonly Quote[] = quoteData.quotes.map((quote) => [
  quote.text,
  quote.author,
]);

const localDayNumber = (date: Date): number => {
  const start = new Date(date.getFullYear(), 0, 0);
  const current = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  // Use calendar days rather than milliseconds so daylight-saving transitions
  // cannot skip or repeat a quote at midnight.
  return Math.round((current.getTime() - start.getTime()) / 86_400_000);
};

export function quoteIndexForDate(date: Date = new Date()): number {
  if (Number.isNaN(date.getTime())) return 0;
  const day = localDayNumber(date);
  return ((day % quotes.length) + quotes.length) % quotes.length;
}

export function quoteForDate(date: Date = new Date()): Quote {
  return quotes[quoteIndexForDate(date)];
}

/** Keep the existing Dashboard/Habits API while allowing deterministic tests. */
export const quoteOfTheDay = (date: Date = new Date()): Quote => quoteForDate(date);
