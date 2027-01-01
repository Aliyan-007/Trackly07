import type { Preferences } from '../types';

export type AppTheme = Preferences['theme'];
export type ThemeConfig = { id: AppTheme; label: string; description: string; icon: string };
export const themes: ThemeConfig[] = [
  { id: 'midnight', label: 'Midnight', description: 'Deep ink with warm accents', icon: '◐' },
  { id: 'pearl', label: 'Pearl', description: 'Clean pearl surfaces', icon: '○' },
];

/** Existing saved palettes remain selectable without becoming new-user defaults. */
export const legacyThemes: ThemeConfig[] = [
  { id: 'superhero', label: 'Superhero', description: 'Saved legacy blue palette', icon: '◆' },
  { id: 'anime', label: 'Anime', description: 'Saved legacy pink palette', icon: '✦' },
  { id: 'galaxy', label: 'Galaxy', description: 'Saved legacy violet palette', icon: '✧' },
  { id: 'nature', label: 'Nature', description: 'Saved legacy green palette', icon: '❧' },
  { id: 'cyberpunk', label: 'Cyberpunk', description: 'Saved legacy neon palette', icon: '⌁' },
];
