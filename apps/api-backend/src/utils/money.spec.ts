import { roundMoney } from './money';

describe('roundMoney', () => {
  it.each([
    [1234.57, 37.04],
    [0.01, 0],
    [999999.99, 30000],
  ])('rounds a fee calculation to two decimal places for %s', (amount, expected) => {
    expect(roundMoney(amount * 0.03)).toBe(expected);
  });

  it('keeps ordinary currency values at two decimal places', () => {
    expect(roundMoney(1234.567)).toBe(1234.57);
  });
});
