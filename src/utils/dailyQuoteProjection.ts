import type { Preferences } from '../types';
import { localDate } from './date.ts';
import { normalizeTheme } from './preferenceDefaults.ts';
import type { Quote } from './quotes.ts';

export type DailyQuoteSnapshot = {
  enabled: boolean;
  text: string;
  author: string;
  index: number;
  date: string;
  updatedAt: string;
  theme: Preferences['theme'];
  stale: boolean;
};

const clean = (value: string, maximum: number): string =>
  value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maximum);

/** Build the only public quote contract accepted by the Android bridge. */
export function buildDailyQuoteSnapshot(input: {
  quote: Quote;
  index: number;
  enabled: boolean;
  theme: Preferences['theme'];
  now?: Date;
  stale?: boolean;
}): DailyQuoteSnapshot {
  const supplied = input.now ? new Date(input.now) : new Date();
  const now = Number.isNaN(supplied.getTime()) ? new Date() : supplied;
  const enabled = input.enabled === true;
  return {
    enabled,
    // Disabled projections contain no quote payload at all.
    text: enabled ? clean(input.quote[0], 240) : '',
    author: enabled ? clean(input.quote[1], 120) : '',
    index: enabled && Number.isInteger(input.index) && input.index >= 0 ? input.index : 0,
    date: localDate(now),
    updatedAt: now.toISOString(),
    theme: normalizeTheme(input.theme),
    stale: !enabled || input.stale === true,
  };
}
