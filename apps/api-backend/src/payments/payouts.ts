import { call, ProviderHttpError } from './providers';

export type PayoutProvider = 'PAYSTACK' | 'FLUTTERWAVE';
export type TransferState = 'SUCCESS' | 'PENDING' | 'FAILED' | 'REVERSED';

export function payoutProvider(): PayoutProvider | null {
  const p = String(process.env.PAYOUT_PROVIDER ?? '').trim().toUpperCase();
  if (p === 'PAYSTACK' && process.env.PAYSTACK_SECRET_KEY) return 'PAYSTACK';
  if (p === 'FLUTTERWAVE' && process.env.FLUTTERWAVE_SECRET_KEY) return 'FLUTTERWAVE';
  return null;
}
/** Money moves without an admin only when AUTO_PAYOUT=true, and only up to the limit. */
export function autoPayoutEnabled(): boolean {
  return process.env.AUTO_PAYOUT === 'true' && payoutProvider() !== null;
}
export function autoPayoutLimit(): number {
  const n = Number(process.env.AUTO_PAYOUT_MAX_NAIRA);
  return Number.isFinite(n) && n > 0 ? n : 500_000;
}

const paystackAuth = () => ({ Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`, 'Content-Type': 'application/json' });
const flutterwaveAuth = () => ({ Authorization: `Bearer ${process.env.FLUTTERWAVE_SECRET_KEY}`, 'Content-Type': 'application/json' });

// ---------- banks ----------

interface Bank { name: string; code: string }
const bankCache = new Map<PayoutProvider, { at: number; banks: Bank[] }>();

async function bankList(provider: PayoutProvider): Promise<Bank[]> {
  const hit = bankCache.get(provider);
  if (hit && Date.now() - hit.at < 6 * 3600 * 1000) return hit.banks;
  let banks: Bank[];
  if (provider === 'PAYSTACK') {
    const body = await call('https://api.paystack.co/bank?country=nigeria&currency=NGN&perPage=200', { headers: paystackAuth() });
    banks = (body?.data ?? []).map((b: any) => ({ name: String(b.name), code: String(b.code) }));
  } else {
    const body = await call('https://api.flutterwave.com/v3/banks/NG', { headers: flutterwaveAuth() });
    banks = (body?.data ?? []).map((b: any) => ({ name: String(b.name), code: String(b.code) }));
  }
  if (!banks.length) throw new Error('Could not load the list of banks.');
  bankCache.set(provider, { at: Date.now(), banks });
  return banks;
}

const ALIASES: Record<string, string> = {
  gtb: 'guaranty trust', gtbank: 'guaranty trust', gt: 'guaranty trust',
  uba: 'united bank for africa', fcmb: 'first city monument', fbn: 'first bank of nigeria',
  firstbank: 'first bank of nigeria', 'first bank': 'first bank of nigeria',
  zenith: 'zenith', access: 'access', opay: 'paycom', palmpay: 'palmpay', kuda: 'kuda', moniepoint: 'moniepoint',
};
const normBank = (s: string) =>
  s.toLowerCase().replace(/&/g, ' and ').replace(/\b(plc|nigeria|nig|limited|ltd|microfinance|mfb|bank)\b/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

export function matchBank(banks: Bank[], typed: string): Bank {
  const raw = typed.trim().toLowerCase();
  const wanted = normBank(ALIASES[raw] ?? ALIASES[normBank(typed)] ?? typed);
  if (!wanted) throw new Error('The saved bank name is empty.');
  const exact = banks.filter((b) => normBank(b.name) === wanted);
  if (exact.length === 1) return exact[0];
  const loose = banks.filter((b) => {
    const n = normBank(b.name);
    return n.includes(wanted) || wanted.includes(n);
  });
  if (loose.length === 1) return loose[0];
  if (loose.length === 0) throw new Error(`Could not find the bank "${typed}". Ask the farmer to fix the bank name.`);
  throw new Error(`The bank name "${typed}" matches several banks. Ask the farmer to type the full bank name.`);
}

export async function resolveBank(provider: PayoutProvider, typed: string): Promise<Bank> {
  return matchBank(await bankList(provider), typed);
}

// ---------- account name check ----------

export async function resolveAccountName(provider: PayoutProvider, bankCode: string, accountNumber: string): Promise<string> {
  if (provider === 'PAYSTACK') {
    const body = await call(
      `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`,
      { headers: paystackAuth() },
    );
    const n = body?.data?.account_name;
    if (!n) throw new Error('The bank could not confirm this account number.');
    return String(n);
  }
  const body = await call('https://api.flutterwave.com/v3/accounts/resolve', {
    method: 'POST',
    headers: flutterwaveAuth(),
    body: JSON.stringify({ account_number: accountNumber, account_bank: bankCode }),
  });
  const n = body?.data?.account_name;
  if (!n) throw new Error('The bank could not confirm this account number.');
  return String(n);
}

/** At least one real name part must match, so a typo is fine but a different person is not. */
export function namesMatch(saved: string, fromBank: string): boolean {
  const parts = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, ' ').split(/\s+/).filter((w) => w.length > 1);
  const a = new Set(parts(saved));
  return parts(fromBank).some((w) => a.has(w));
}

// ---------- transfers ----------

export interface TransferInput {
  reference: string;
  amountNaira: number;
  bankCode: string;
  accountNumber: string;
  accountName: string;
  narration: string;
}
export interface TransferResult { state: TransferState; message?: string }

const mapPaystack = (s: string): TransferState =>
  s === 'success' ? 'SUCCESS' : s === 'failed' || s === 'rejected' || s === 'blocked' ? 'FAILED' : s === 'reversed' ? 'REVERSED' : 'PENDING';
const mapFlutterwave = (s: string): TransferState =>
  s === 'SUCCESSFUL' ? 'SUCCESS' : s === 'FAILED' ? 'FAILED' : 'PENDING';

export async function sendTransfer(provider: PayoutProvider, t: TransferInput): Promise<TransferResult> {
  if (provider === 'PAYSTACK') {
    const rec = await call('https://api.paystack.co/transferrecipient', {
      method: 'POST',
      headers: paystackAuth(),
      body: JSON.stringify({ type: 'nuban', name: t.accountName, account_number: t.accountNumber, bank_code: t.bankCode, currency: 'NGN' }),
    });
    const code = rec?.data?.recipient_code;
    if (!code) throw new ProviderHttpError('Paystack did not accept the bank account.', 400);
    const body = await call('https://api.paystack.co/transfer', {
      method: 'POST',
      headers: paystackAuth(),
      body: JSON.stringify({ source: 'balance', amount: Math.round(t.amountNaira * 100), recipient: code, reason: t.narration, reference: t.reference, currency: 'NGN' }),
    });
    const status = String(body?.data?.status ?? '');
    if (status === 'otp') return { state: 'FAILED', message: 'Paystack wants an OTP for transfers. Turn off "Confirm transfers before sending" in Paystack settings, then try again.' };
    return { state: mapPaystack(status), message: body?.message };
  }
  const body = await call('https://api.flutterwave.com/v3/transfers', {
    method: 'POST',
    headers: flutterwaveAuth(),
    body: JSON.stringify({
      account_bank: t.bankCode,
      account_number: t.accountNumber,
      amount: t.amountNaira,
      currency: 'NGN',
      narration: t.narration,
      reference: t.reference,
      beneficiary_name: t.accountName,
    }),
  });
  return { state: mapFlutterwave(String(body?.data?.status ?? '').toUpperCase()), message: body?.message };
}

/** Ask the provider what happened to a transfer. A 404 means it was never created. */
export async function verifyTransfer(provider: PayoutProvider, reference: string): Promise<TransferResult> {
  try {
    if (provider === 'PAYSTACK') {
      const body = await call(`https://api.paystack.co/transfer/verify/${encodeURIComponent(reference)}`, { headers: paystackAuth() });
      return { state: mapPaystack(String(body?.data?.status ?? '')), message: body?.data?.reason };
    }
    const body = await call(`https://api.flutterwave.com/v3/transfers?reference=${encodeURIComponent(reference)}`, { headers: flutterwaveAuth() });
    const hit = (body?.data ?? [])[0];
    if (!hit) return { state: 'FAILED', message: 'The provider has no record of this transfer.' };
    return { state: mapFlutterwave(String(hit.status ?? '').toUpperCase()), message: hit.complete_message };
  } catch (e: any) {
    if (e instanceof ProviderHttpError && e.status === 404) return { state: 'FAILED', message: 'The provider has no record of this transfer.' };
    throw e;
  }
}

// ---------- card refunds ----------

export async function refundCard(provider: PayoutProvider | 'PAYSTACK' | 'FLUTTERWAVE', input: { reference: string; providerRef?: string | null; amountNaira: number }): Promise<void> {
  if (provider === 'PAYSTACK') {
    await call('https://api.paystack.co/refund', {
      method: 'POST',
      headers: paystackAuth(),
      body: JSON.stringify({ transaction: input.reference, amount: Math.round(input.amountNaira * 100) }),
    });
    return;
  }
  if (!input.providerRef) throw new ProviderHttpError('This payment has no Flutterwave id saved, so refund it from the Flutterwave dashboard.', 400);
  await call(`https://api.flutterwave.com/v3/transactions/${encodeURIComponent(input.providerRef)}/refund`, {
    method: 'POST',
    headers: flutterwaveAuth(),
    body: JSON.stringify({ amount: input.amountNaira }),
  });
}

export { ProviderHttpError };

export type TransferOutcome =
  | { kind: 'DONE'; result: TransferResult }
  | { kind: 'REFUSED'; message: string }
  | { kind: 'UNKNOWN' };

/**
 * Bank lookup, account-name check and transfer in one step.
 * REFUSED: nothing was sent, safe to fail. UNKNOWN: the provider may or may not have sent it, so check before retrying.
 */
export async function executeTransfer(
  provider: PayoutProvider,
  t: { reference: string; amountNaira: number; bankName: string; accountNumber: string; accountName: string; narration: string },
): Promise<TransferOutcome> {
  try {
    const bank = await resolveBank(provider, t.bankName);
    const resolved = await resolveAccountName(provider, bank.code, t.accountNumber);
    if (!namesMatch(t.accountName, resolved)) {
      return { kind: 'REFUSED', message: `The bank says this account belongs to "${resolved}", not "${t.accountName}". Check the details before sending.` };
    }
    const result = await sendTransfer(provider, {
      reference: t.reference,
      amountNaira: t.amountNaira,
      bankCode: bank.code,
      accountNumber: t.accountNumber,
      accountName: resolved,
      narration: t.narration.slice(0, 60),
    });
    return { kind: 'DONE', result };
  } catch (e: any) {
    if (e instanceof ProviderHttpError) return { kind: 'REFUSED', message: e.message };
    if (e instanceof Error && !/abort|fetch|network|timeout|ECONN|ENOTFOUND/i.test(e.message)) return { kind: 'REFUSED', message: e.message };
    return { kind: 'UNKNOWN' };
  }
}
