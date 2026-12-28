import { decryptIdNumber, encryptIdNumber, hashIdNumber, idLast4, isEncrypted } from './kyc-crypto';

describe('kyc-crypto', () => {
  const OLD = process.env.KYC_ENCRYPTION_KEY;
  beforeAll(() => { process.env.KYC_ENCRYPTION_KEY = 'a'.repeat(64); });
  afterAll(() => { process.env.KYC_ENCRYPTION_KEY = OLD; });

  it('round-trips and never stores the plain number', () => {
    const enc = encryptIdNumber('12345678901');
    expect(isEncrypted(enc)).toBe(true);
    expect(enc).not.toContain('12345678901');
    expect(decryptIdNumber(enc)).toBe('12345678901');
  });

  it('uses a fresh nonce each time', () => {
    expect(encryptIdNumber('12345678901')).not.toBe(encryptIdNumber('12345678901'));
  });

  it('rejects tampered ciphertext', () => {
    const enc = encryptIdNumber('12345678901');
    const bad = enc.slice(0, -4) + (enc.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    expect(() => decryptIdNumber(bad)).toThrow();
  });

  it('hashes deterministically and ignores case/space', () => {
    expect(hashIdNumber('ab123456')).toBe(hashIdNumber(' AB123456 '));
    expect(hashIdNumber('ab123456')).not.toBe(hashIdNumber('ab123457'));
  });

  it('shows last four from the column or legacy plaintext, never from ciphertext', () => {
    expect(idLast4({ kycNinLast4: '8901', kycNin: encryptIdNumber('12345678901') })).toBe('8901');
    expect(idLast4({ kycNin: '12345678901' })).toBe('8901');
    expect(idLast4({ kycNin: encryptIdNumber('12345678901') })).toBeNull();
  });
});
