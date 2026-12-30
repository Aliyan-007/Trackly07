export const TARGET_PHONE_WIDTHS = [320, 360, 375, 390, 412, 430] as const;
export const TARGET_VIEWPORT_WIDTHS = [
  320, 360, 375, 390, 393, 412, 430, 600, 768, 1024,
] as const;
export const COMPACT_CALENDAR_MAX_WIDTH = 1100;
export const MIN_TOUCH_TARGET = 48;

/** The wide timetable is reserved for layouts that can contain its seven columns. */
export function isCompactCalendar(width: number): boolean {
  return width <= COMPACT_CALENDAR_MAX_WIDTH;
}

/** A one-pixel tolerance covers browser rounding without hiding real overflow. */
export function hasUnintendedOverflow(contentWidth: number, viewportWidth: number): boolean {
  return contentWidth > viewportWidth + 1;
}

export function hasAccessibleTouchTarget(size: number): boolean {
  return size >= MIN_TOUCH_TARGET;
}
