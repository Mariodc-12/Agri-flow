import { createHmac, timingSafeEqual } from 'crypto';

export type CardProvider = 'PAYSTACK' | 'FLUTTERWAVE';

export interface BankDetails {
  bankName: string;
  accountNumber: string;
  accountName: string;
}

export function paystackEnabled(): boolean {
  return !!process.env.PAYSTACK_SECRET_KEY;
}
export function flutterwaveEnabled(): boolean {
  return !!process.env.FLUTTERWAVE_SECRET_KEY;
}
export function bankTransferDetails(): BankDetails | null {
  const bankName = process.env.BANK_TRANSFER_BANK_NAME;
  const accountNumber = process.env.BANK_TRANSFER_ACCOUNT_NUMBER;
  const accountName = process.env.BANK_TRANSFER_ACCOUNT_NAME;
  if (!bankName || !accountNumber || !accountName) return null;
  return { bankName, accountNumber, accountName };
}

export interface CheckoutInput {
  reference: string;
  amountNaira: number;
  email: string;
  name: string;
  phone: string;
  returnUrl: string;
}
export interface VerifiedPayment {
  paid: boolean;
  amountNaira: number;
  currency: string;
  providerRef?: string;
}

const kobo = (naira: number) => Math.round(naira * 100);

/** The provider answered with an error (so the request was definitely refused), as opposed to a timeout. */
export class ProviderHttpError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function call(url: string, init: any): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ProviderHttpError(body?.message || `Payment provider error (${res.status})`, res.status);
  }
  return body;
}

export async function paystackInitialize(i: CheckoutInput): Promise<string> {
  const body = await call('https://api.paystack.co/transaction/initialize', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: i.email,
      amount: kobo(i.amountNaira),
      currency: 'NGN',
      reference: i.reference,
      callback_url: i.returnUrl,
    }),
  });
  const url = body?.data?.authorization_url;
  if (!url) throw new Error('Paystack did not return a checkout link.');
  return url;
}

export async function paystackVerify(reference: string): Promise<VerifiedPayment> {
  const body = await call(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
  });
  const d = body?.data ?? {};
  return {
    paid: d.status === 'success',
    amountNaira: Number(d.amount) / 100,
    currency: String(d.currency ?? ''),
    providerRef: d.id ? String(d.id) : undefined,
  };
}

export function paystackSignatureValid(rawBody: Buffer | undefined, signature: string | undefined): boolean {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret || !rawBody || !signature) return false;
  const expected = createHmac('sha512', secret).update(rawBody).digest('hex');
  return safeEqual(expected, signature);
}

export async function flutterwaveInitialize(i: CheckoutInput): Promise<string> {
  const body = await call('https://api.flutterwave.com/v3/payments', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.FLUTTERWAVE_SECRET_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tx_ref: i.reference,
      amount: i.amountNaira,
      currency: 'NGN',
      redirect_url: i.returnUrl,
      customer: { email: i.email, name: i.name, phonenumber: i.phone },
      customizations: { title: 'AgriFlow' },
    }),
  });
  const url = body?.data?.link;
  if (!url) throw new Error('Flutterwave did not return a checkout link.');
  return url;
}

export async function flutterwaveVerify(reference: string): Promise<VerifiedPayment> {
  const body = await call(
    `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(reference)}`,
    { headers: { Authorization: `Bearer ${process.env.FLUTTERWAVE_SECRET_KEY}` } },
  );
  const d = body?.data ?? {};
  return {
    paid: d.status === 'successful',
    amountNaira: Number(d.amount),
    currency: String(d.currency ?? ''),
    providerRef: d.id ? String(d.id) : undefined,
  };
}

export function flutterwaveHashValid(header: string | undefined): boolean {
  const secret = process.env.FLUTTERWAVE_SECRET_HASH;
  if (!secret || !header) return false;
  return safeEqual(secret, header);
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
