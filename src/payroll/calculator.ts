import { PayType } from '../common/enums';
import { divRound, percentOf } from '../common/money';

/** Hours per week paid at the regular rate. */
export const OVERTIME_THRESHOLD = 40;

export interface Bracket {
  lowerCents: number;
  /** null = no upper limit */
  upperCents: number | null;
  rateBp: number;
}

export interface Rates {
  brackets: Bracket[];
  socialBp: number;
  pensionBp: number;
}

export const DEFAULT_RATES: Rates = {
  brackets: [
    { lowerCents: 0, upperCents: 100_000, rateBp: 0 },
    { lowerCents: 100_000, upperCents: 400_000, rateBp: 1500 },
    { lowerCents: 400_000, upperCents: null, rateBp: 2500 },
  ],
  socialBp: 500,
  pensionBp: 300,
};

export interface PayInput {
  payType: PayType;
  annualSalaryCents: number;
  hourlyRateCents: number;
  /** Total hours of each approved week in the period. */
  weeklyHours: number[];
  pensionOptIn: boolean;
  otherDeductionCents: number;
}

export interface PayResult {
  regularHours: number;
  overtimeHours: number;
  grossCents: number;
  taxCents: number;
  socialCents: number;
  pensionCents: number;
  otherCents: number;
  netCents: number;
}

export class PayrollInputError extends Error {}

export function splitWeek(hours: number): { regular: number; overtime: number } {
  if (hours > OVERTIME_THRESHOLD) {
    return { regular: OVERTIME_THRESHOLD, overtime: hours - OVERTIME_THRESHOLD };
  }
  return { regular: hours, overtime: 0 };
}

const centiHours = (h: number) => Math.round(h * 100);

/** rate * regular + rate * 1.5 * overtime, in cents. */
export function hourlyGross(rateCents: number, regular: number, overtime: number): number {
  return divRound(2 * rateCents * centiHours(regular) + 3 * rateCents * centiHours(overtime), 200);
}

/** Progressive (marginal) income tax on a monthly gross amount. */
export function incomeTax(grossCents: number, brackets: Bracket[]): number {
  let num = 0;
  for (const b of brackets) {
    if (grossCents <= b.lowerCents) continue;
    const top = b.upperCents !== null && grossCents > b.upperCents ? b.upperCents : grossCents;
    num += (top - b.lowerCents) * b.rateBp;
  }
  return divRound(num, 10000);
}

export function calculatePay(input: PayInput, rates: Rates = DEFAULT_RATES): PayResult {
  let regularHours = 0;
  let overtimeHours = 0;
  let grossCents: number;

  if (input.payType === PayType.SALARIED) {
    if (input.annualSalaryCents <= 0) throw new PayrollInputError('Annual salary must be positive');
    grossCents = divRound(input.annualSalaryCents, 12);
  } else if (input.payType === PayType.HOURLY) {
    if (input.hourlyRateCents <= 0) throw new PayrollInputError('Hourly rate must be positive');
    for (const h of input.weeklyHours) {
      if (h < 0) throw new PayrollInputError('Hours cannot be negative');
      const { regular, overtime } = splitWeek(h);
      regularHours += regular;
      overtimeHours += overtime;
    }
    grossCents = hourlyGross(input.hourlyRateCents, regularHours, overtimeHours);
  } else {
    throw new PayrollInputError(`Unknown pay type ${input.payType}`);
  }
  if (input.otherDeductionCents < 0) throw new PayrollInputError('Other deductions cannot be negative');

  const taxCents = incomeTax(grossCents, rates.brackets);
  const socialCents = percentOf(grossCents, rates.socialBp);
  const pensionCents = input.pensionOptIn ? percentOf(grossCents, rates.pensionBp) : 0;
  const otherCents = input.otherDeductionCents;
  const netCents = grossCents - taxCents - socialCents - pensionCents - otherCents;

  return { regularHours, overtimeHours, grossCents, taxCents, socialCents, pensionCents, otherCents, netCents };
}

/** Brackets must start at 0, be contiguous, and only the last may be open-ended. */
export function validateBrackets(brackets: Bracket[]): string | null {
  if (brackets.length === 0) return 'At least one tax bracket is required';
  if (brackets[0].lowerCents !== 0) return 'The first bracket must start at 0';
  for (let i = 0; i < brackets.length; i++) {
    const b = brackets[i];
    if (b.rateBp < 0 || b.rateBp > 10000) return `Bracket ${i + 1}: rate must be between 0 and 100%`;
    const last = i === brackets.length - 1;
    if (last && b.upperCents !== null) return 'The last bracket must not have an upper limit';
    if (!last) {
      if (b.upperCents === null || b.upperCents <= b.lowerCents) return `Bracket ${i + 1}: upper limit must be above the lower limit`;
      if (brackets[i + 1].lowerCents !== b.upperCents) return `Bracket ${i + 2} must start where bracket ${i + 1} ends`;
    }
  }
  return null;
}
