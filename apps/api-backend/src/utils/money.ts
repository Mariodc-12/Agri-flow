/** Round currency calculations to the nearest kobo before persistence or payout arithmetic. */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
