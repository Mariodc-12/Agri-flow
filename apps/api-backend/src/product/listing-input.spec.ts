import { BadRequestException } from '@nestjs/common';
import { cleanText, ownImages, positiveNumber } from './listing-input';
import { dealFee, round2 } from '../common/money';
import { lagosEndOfDay, lagosToday } from '../common/lagos';

const ok = 'https://res.cloudinary.com/demo/image/upload/v1/a.jpg';

describe('listing input', () => {
  beforeAll(() => { process.env.CLOUDINARY_CLOUD_NAME = 'demo'; });
  afterAll(() => { delete process.env.CLOUDINARY_CLOUD_NAME; });

  it.each([0, -1, 'abc', 1e12, '', null, undefined, {}])('refuses %p as a price', (bad) => {
    expect(() => positiveNumber(bad, 'price', 1e10)).toThrow(BadRequestException);
  });
  it('refuses empty or oversized text', () => {
    expect(() => cleanText('   ', 'crop', 2, 60)).toThrow(BadRequestException);
    expect(() => cleanText('x'.repeat(61), 'crop', 2, 60)).toThrow(BadRequestException);
    expect(cleanText('  Maize ', 'crop', 2, 60)).toBe('Maize');
  });
  it('accepts only our own photos, five at most', () => {
    expect(ownImages([ok])).toEqual([ok]);
    expect(() => ownImages(['https://evil.example/x.jpg'])).toThrow(BadRequestException);
    expect(() => ownImages(['https://res.cloudinary.com/other/image/upload/a.jpg'])).toThrow(BadRequestException);
    expect(() => ownImages(Array(20).fill(ok))).toThrow(BadRequestException);
  });
});

describe('money and dates', () => {
  it.each([1234.57, 0.01, 999999.99])('keeps the fee on %p to whole kobo', (amount) => {
    const fee = dealFee(amount);
    expect(round2(fee)).toBe(fee);
    expect(round2(round2(amount - fee) + fee)).toBe(amount);
  });
  it('uses the Lagos calendar day', () => {
    // 00:30 in Lagos on 2 January is still 1 January in UTC.
    expect(lagosToday(Date.parse('2027-01-01T23:30:00Z')).toISOString()).toBe('2027-01-02T00:00:00.000Z');
    expect(lagosEndOfDay(new Date('2027-01-02T00:00:00Z')).toISOString()).toBe('2027-01-02T22:59:59.999Z');
  });
});
