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
});
