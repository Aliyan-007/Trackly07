/**
 * Presentation-only mapping for colors stored by earlier Trackly versions.
 * It deliberately leaves the stored value and custom user choices untouched.
 */
const legacyGraphicTokens: Record<string, string> = {
  '#6366f1': 'var(--t-graphic-1)',
  '#6b8fc9': 'var(--t-graphic-5)',
  '#4f91d0': 'var(--t-graphic-5)',
  '#54a580': 'var(--t-graphic-5)',
  '#42a37b': 'var(--t-graphic-5)',
  '#df7c62': 'var(--t-graphic-2)',
  '#ed7d61': 'var(--t-graphic-2)',
  '#c59d5f': 'var(--t-graphic-3)',
  '#bd8b55': 'var(--t-graphic-3)',
  '#7c6ee6': 'var(--t-graphic-4)',
  '#896ac3': 'var(--t-graphic-4)',
};

export function paletteColor(color: string): string {
  return legacyGraphicTokens[color.trim().toLowerCase()] || color;
}

/** Add a translucent fill without concatenating onto a CSS variable. */
export function paletteAlpha(color: string, percentage = 10): string {
  const resolved = paletteColor(color);
  if (/^#[0-9a-f]{6}$/i.test(resolved)) {
    const alpha = Math.round((percentage / 100) * 255)
      .toString(16)
      .padStart(2, '0');
    return `${resolved}${alpha}`;
  }
  return `color-mix(in srgb, ${resolved} ${percentage}%, transparent)`;
}
