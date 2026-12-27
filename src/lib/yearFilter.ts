/*
 * The years the app offers, from ksetaria-web's data/monthYearFilters.js:
 * every year list, the Calendar's arrows and the forms' date pickers keep to
 * them. Ksetaria has no data before 2026, so nothing earlier is offered; the
 * list still falls back to the current year if the clock is somehow earlier.
 */

export const FILTER_YEAR_START = 2026;
export const FILTER_YEAR_AHEAD = 1;

export function firstFilterYear(now = new Date()) {
  return Math.min(FILTER_YEAR_START, now.getFullYear());
}

export function lastFilterYear(now = new Date()) {
  return now.getFullYear() + FILTER_YEAR_AHEAD;
}

/** The choices of a year filter. */
export function yearFilterOptions(now = new Date()) {
  const first = firstFilterYear(now);
  return Array.from({ length: lastFilterYear(now) - first + 1 }, (_, index) => ({
    value: first + index,
    label: String(first + index),
  }));
}
