/** Naira amounts are kept to whole kobo (2 decimals). */
export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export const DEAL_FEE_RATE = 0.03;
export const dealFee = (amount: number): number => round2(amount * DEAL_FEE_RATE);
