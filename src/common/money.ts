/**
 * Money helpers. Amounts are integer cents, rates are basis points
 * (1 bp = 0.01%), so no floating point drift reaches the payslips.
 */

/** Integer division rounding half away from zero (half-up for positives). */
export function divRound(num: number, den: number): number {
  if (num < 0) return -divRound(-num, den);
  return Math.floor((num + Math.floor(den / 2)) / den);
}

export function percentOf(cents: number, bp: number): number {
  return divRound(cents * bp, 10000);
}

function groupThousands(n: number): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 123456 -> "$1,234.56" */
export function formatUsd(cents: number): string {
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const s = `$${groupThousands(Math.floor(abs / 100))}.${String(abs % 100).padStart(2, '0')}`;
  return neg ? `-${s}` : s;
}

/** 123456 -> "1234.56" (CSV, form inputs) */
export function formatDecimal(cents: number): string {
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const s = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
  return neg ? `-${s}` : s;
}

/**
 * Parses "1,250.50" / "$90000" into hundredths. Returns null for anything
 * that is not a number with at most two decimals.
 */
export function parseDecimal(input: string | number | undefined | null): number | null {
  if (input === undefined || input === null) return null;
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    const v = Math.round(input * 100);
    return Math.abs(v - input * 100) < 1e-6 ? v : null;
  }
  const s = input.trim().replace(/^\$/, '').replace(/,/g, '').trim();
  const m = /^(-)?(\d*)(?:\.(\d{1,2}))?$/.exec(s);
  if (!m || (m[2] === '' && m[3] === undefined)) return null;
  const whole = parseInt(m[2] || '0', 10);
  const frac = m[3] ? parseInt(m[3].padEnd(2, '0'), 10) : 0;
  const v = whole * 100 + frac;
  return m[1] ? -v : v;
}

/** 1500 -> "15", 250 -> "2.5" */
export function formatPercent(bp: number): string {
  if (bp % 100 === 0) return String(bp / 100);
  return formatDecimal(bp).replace(/0+$/, '');
}
