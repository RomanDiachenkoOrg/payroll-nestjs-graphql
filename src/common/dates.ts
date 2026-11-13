/** Date-only helpers. All dates are stored as UTC midnight. */

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseDateOnly(value: string | undefined | null): Date | null {
  if (!value) return null;
  const m = DATE_RE.exec(value.trim());
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
  return d;
}

export function toDateOnly(d: Date | null | undefined): string {
  if (!d) return '';
  return d.toISOString().slice(0, 10);
}

export function todayUtc(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export function addDays(d: Date, days: number): Date {
  const r = new Date(d.getTime());
  r.setUTCDate(r.getUTCDate() + days);
  return r;
}

export function isMonday(d: Date): boolean {
  return d.getUTCDay() === 1;
}

/** Monday on or before the given date. */
export function weekStart(d: Date): Date {
  const day = todayUtc(d);
  const offset = (day.getUTCDay() + 6) % 7;
  return addDays(day, -offset);
}

export interface Period {
  start: Date;
  end: Date;
}

/** "2026-10" -> first and last day of October 2026. */
export function monthPeriod(month: string): Period | null {
  const m = /^(\d{4})-(\d{2})$/.exec((month ?? '').trim());
  if (!m || +m[2] < 1 || +m[2] > 12) return null;
  const start = new Date(Date.UTC(+m[1], +m[2] - 1, 1));
  const end = new Date(Date.UTC(+m[1], +m[2], 0));
  return { start, end };
}

export function monthLabel(d: Date): string {
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function toMonth(d: Date): string {
  return d.toISOString().slice(0, 7);
}
