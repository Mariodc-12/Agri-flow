import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'crypto';

const PREFIX = 'v1:';

/** KYC_ENCRYPTION_KEY: 32 random bytes, hex (64 chars) or base64. Held only in the API environment. */
function loadKey(): Buffer | null {
  const raw = process.env.KYC_ENCRYPTION_KEY?.trim();
  if (!raw) return null;
  const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  if (key.length !== 32) throw new Error('KYC_ENCRYPTION_KEY must be 32 bytes (64 hex characters or base64).');
  return key;
}

export function kycEncryptionConfigured(): boolean {
  try { return !!loadKey(); } catch { return false; }
}

export function isEncrypted(value?: string | null): boolean {
  return !!value && value.startsWith(PREFIX);
}

export function encryptIdNumber(plain: string): string {
  const key = loadKey();
  if (!key) throw new Error('KYC_ENCRYPTION_KEY is not configured.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), ct]).toString('base64');
}

export function decryptIdNumber(value: string): string {
  const key = loadKey();
  if (!key) throw new Error('KYC_ENCRYPTION_KEY is not configured.');
  if (!isEncrypted(value)) return value; // legacy plaintext, not yet migrated
  const buf = Buffer.from(value.slice(PREFIX.length), 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
  decipher.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString('utf8');
}

/** Keyed hash so duplicate ID numbers can be detected without revealing them. */
export function hashIdNumber(plain: string): string {
  const key = loadKey();
  if (!key) throw new Error('KYC_ENCRYPTION_KEY is not configured.');
  const hmacKey = createHash('sha256').update(Buffer.concat([key, Buffer.from('kyc-id-hash')])).digest();
  return createHmac('sha256', hmacKey).update(plain.trim().toUpperCase()).digest('hex');
}

/** Last four characters for display, from the dedicated column or a legacy plaintext value. */
export function idLast4(row: { kycNinLast4?: string | null; kycNin?: string | null }): string | null {
  if (row.kycNinLast4) return row.kycNinLast4;
  if (row.kycNin && !isEncrypted(row.kycNin)) return String(row.kycNin).slice(-4);
  return null;
}
