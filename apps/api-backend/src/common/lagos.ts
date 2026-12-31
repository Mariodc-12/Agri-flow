/** Nigeria is UTC+1 all year (no daylight saving). Dates are stored in UTC. */
export const LAGOS_OFFSET_MS = 3600 * 1000;
const DAY = 24 * 3600 * 1000;

/** Today's calendar date in Lagos, as the UTC-midnight value that date-only fields use. */
export function lagosToday(now = Date.now()): Date {
  const d = new Date(now + LAGOS_OFFSET_MS);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

/** The instant a calendar date begins in Lagos. */
export const lagosStartOfDay = (date: Date): Date => new Date(date.getTime() - LAGOS_OFFSET_MS);

/** The last instant of a calendar date in Lagos. */
export const lagosEndOfDay = (date: Date): Date => new Date(date.getTime() + DAY - LAGOS_OFFSET_MS - 1);
