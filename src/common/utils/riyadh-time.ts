/**
 * Day and week boundaries in Saudi time. Riyadh is UTC+3 all year (no daylight
 * saving), so a fixed offset is exact. "Today" and "this week" on the
 * dashboard, and a bare date in a filter, mean Riyadh's calendar, not the
 * server's: a lead at 01:00 Riyadh time belongs to that day even though it is
 * still the day before in UTC.
 */
const OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Start of the Riyadh calendar day containing `now`, as a UTC instant. */
export function riyadhDayStart(now: Date = new Date()): Date {
  const local = now.getTime() + OFFSET_MS;
  return new Date(Math.floor(local / DAY_MS) * DAY_MS - OFFSET_MS);
}

/** Start of the Riyadh week (Sunday, the Saudi working week) containing `now`. */
export function riyadhWeekStart(now: Date = new Date()): Date {
  const dayStart = riyadhDayStart(now);
  // getUTCDay of the shifted instant is the Riyadh weekday (0 = Sunday).
  const weekday = new Date(dayStart.getTime() + OFFSET_MS).getUTCDay();
  return new Date(dayStart.getTime() - weekday * DAY_MS);
}

/** A YYYY-MM-DD date as the whole Riyadh day: [start, end] inclusive. */
export function riyadhDateBounds(date: string): { start: Date; end: Date } {
  const start = new Date(`${date}T00:00:00.000+03:00`);
  return { start, end: new Date(start.getTime() + DAY_MS - 1) };
}
