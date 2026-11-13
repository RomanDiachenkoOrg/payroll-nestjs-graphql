import { PayType } from '../common/enums';
import { calculatePay, DEFAULT_RATES, incomeTax, PayrollInputError, splitWeek, validateBrackets } from './calculator';

const base = { annualSalaryCents: 0, hourlyRateCents: 0, weeklyHours: [], pensionOptIn: false, otherDeductionCents: 0 };

describe('payroll calculator', () => {
  describe('splitWeek', () => {
    it.each([
      [20, 20, 0],
      [40, 40, 0],
      [46.5, 40, 6.5],
      [0, 0, 0],
    ])('%p hours -> %p regular, %p overtime', (hours, regular, overtime) => {
      expect(splitWeek(hours)).toEqual({ regular, overtime });
    });
  });

  describe('incomeTax', () => {
    it.each([
      [80_000, 0],
      [100_000, 0],
      [250_000, 22_500],
      [400_000, 45_000],
      [500_000, 70_000],
      [100_010, 2], // 0.10 * 15% = 0.015 -> 0.02 (half-up)
    ])('gross %p cents -> tax %p cents', (gross, tax) => {
      expect(incomeTax(gross, DEFAULT_RATES.brackets)).toBe(tax);
    });
  });

  describe('calculatePay', () => {
    it.each([
      {
        name: 'salaried with pension and health insurance',
        input: { ...base, payType: PayType.SALARIED, annualSalaryCents: 6_000_000, pensionOptIn: true, otherDeductionCents: 12_000 },
        expected: { grossCents: 500_000, taxCents: 70_000, socialCents: 25_000, pensionCents: 15_000, otherCents: 12_000, netCents: 378_000 },
      },
      {
        name: 'salaried without pension',
        input: { ...base, payType: PayType.SALARIED, annualSalaryCents: 3_600_000 },
        expected: { grossCents: 300_000, taxCents: 30_000, socialCents: 15_000, pensionCents: 0, otherCents: 0, netCents: 255_000 },
      },
      {
        name: 'hourly with overtime in one week',
        input: { ...base, payType: PayType.HOURLY, hourlyRateCents: 2000, weeklyHours: [40, 45, 38, 40] },
        expected: { regularHours: 158, overtimeHours: 5, grossCents: 331_000, taxCents: 34_650, socialCents: 16_550, netCents: 279_800 },
      },
      {
        name: 'hourly, small month, rounding',
        input: { ...base, payType: PayType.HOURLY, hourlyRateCents: 1950, weeklyHours: [10, 12.5] },
        expected: { regularHours: 22.5, overtimeHours: 0, grossCents: 43_875, taxCents: 0, socialCents: 2194, netCents: 41_681 },
      },
    ])('$name', ({ input, expected }) => {
      expect(calculatePay(input)).toMatchObject(expected);
    });

    it.each([
      { ...base, payType: PayType.SALARIED },
      { ...base, payType: PayType.HOURLY, weeklyHours: [10] },
      { ...base, payType: PayType.HOURLY, hourlyRateCents: 1000, weeklyHours: [-1] },
    ])('rejects invalid input %#', (input) => {
      expect(() => calculatePay(input)).toThrow(PayrollInputError);
    });
  });

  describe('validateBrackets', () => {
    it('accepts the defaults', () => {
      expect(validateBrackets(DEFAULT_RATES.brackets)).toBeNull();
    });
    it('rejects gaps', () => {
      expect(
        validateBrackets([
          { lowerCents: 0, upperCents: 100_000, rateBp: 0 },
          { lowerCents: 150_000, upperCents: null, rateBp: 1500 },
        ]),
      ).toMatch(/must start where/);
    });
  });
});
