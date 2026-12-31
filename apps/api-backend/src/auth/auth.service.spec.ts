import { UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { verifyToken } from './jwt.util';

process.env.JWT_SECRET = 'test-secret-test-secret-1234';

const phone = { consumeIfRequired: jest.fn().mockResolvedValue(false) } as any;

describe('AuthService', () => {
  it('rejects wrong passwords and suspended accounts with the same message', async () => {
    const hash = await bcrypt.hash('correct-horse', 4);
    const base = { id: 'u1', passwordHash: hash, isSuspended: false, tokenVersion: 0, isAdmin: false };
    const mk = (user: any) => new AuthService({ farmer: { findFirst: jest.fn().mockResolvedValue(user) } } as any, phone);

    await expect(mk(base).login({ identifier: 'a@b.co', password: 'wrong-password' })).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(mk({ ...base, isSuspended: true }).login({ identifier: 'a@b.co', password: 'correct-horse' })).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(mk(null).login({ identifier: 'a@b.co', password: 'correct-horse' })).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('issues a token carrying the account token version on login', async () => {
    const hash = await bcrypt.hash('correct-horse', 4);
    const user = { id: 'u1', passwordHash: hash, isSuspended: false, tokenVersion: 3, isAdmin: false };
    const svc = new AuthService({ farmer: { findFirst: jest.fn().mockResolvedValue(user) } } as any, phone);
    const { token } = await svc.login({ identifier: 'a@b.co', password: 'correct-horse' });
    expect(verifyToken(token)).toMatchObject({ sub: 'u1', tv: 3 });
  });

  it('keeps non-admins out of the admin login', async () => {
    const hash = await bcrypt.hash('correct-horse', 4);
    const user = { id: 'u1', passwordHash: hash, isSuspended: false, tokenVersion: 0, isAdmin: false };
    const svc = new AuthService({ farmer: { findFirst: jest.fn().mockResolvedValue(user) } } as any, phone);
    await expect(svc.loginAdmin({ identifier: 'a@b.co', password: 'correct-horse' })).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('does not allow a passwordless legacy account to be claimed without verified phone ownership', async () => {
    const farmer = {
      findUnique: jest.fn().mockResolvedValue({ id: 'legacy-1', phone: '+2348012345678', passwordHash: null, isAdmin: false }),
      updateMany: jest.fn(),
      create: jest.fn(),
    };
    const svc = new AuthService({ farmer } as any, { consumeIfRequired: jest.fn().mockResolvedValue(false) } as any);
    await expect(svc.register({
      name: 'Legacy User', location: 'Ibadan', phone: '+2348012345678',
      email: 'legacy@example.com', username: 'legacy_user', password: 'secure-pass-123',
    })).rejects.toThrow('Verify this phone number');
    expect(farmer.updateMany).not.toHaveBeenCalled();
  });

  it('claims a legacy account only with a consumed SMS verification code', async () => {
    const legacy = { id: 'legacy-1', phone: '+2348012345678', passwordHash: null, isAdmin: false };
    const upgraded = { ...legacy, name: 'Legacy User', passwordHash: 'hash', tokenVersion: 0 };
    const farmer = {
      findUnique: jest.fn().mockResolvedValueOnce(legacy).mockResolvedValueOnce(upgraded),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    };
    const svc = new AuthService({ farmer } as any, { consumeIfRequired: jest.fn().mockResolvedValue(true) } as any);
    const result = await svc.register({
      name: 'Legacy User', location: 'Ibadan', phone: '+2348012345678',
      email: 'legacy@example.com', username: 'legacy_user', password: 'secure-pass-123', phoneCode: '123456',
    });
    expect(result.user.id).toBe('legacy-1');
    expect(farmer.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'legacy-1', passwordHash: null, isAdmin: false },
    }));
  });

});
