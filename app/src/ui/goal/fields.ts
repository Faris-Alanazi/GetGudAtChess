// The two goal fields: a rating and a date.

export const RATING_MIN = 100;
export const RATING_MAX = 3500;

/** A time as the value of a date field (the local date); empty for "no date". */
export function dateInput(t: number): string {
  if (!t) return '';
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The value of a date field as a time (local midnight), or null when it is not a real date. */
export function dateFromInput(v: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  // an impossible date (30 February) rolls over to another day
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return date.getTime();
}

/** A rating field as a whole number from 100 to 3500, or null. */
export function ratingFromInput(v: string): number | null {
  const text = v.trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return n >= RATING_MIN && n <= RATING_MAX ? n : null;
}

/** The goal typed into the two fields, or null while it is not a goal yet: a sensible rating and a date after `after`. */
export function readGoal(rating: string, date: string, after: number): { rating: number; date: number } | null {
  const r = ratingFromInput(rating);
  const d = dateFromInput(date);
  if (r === null || d === null || d <= after) return null;
  return { rating: r, date: d };
}
