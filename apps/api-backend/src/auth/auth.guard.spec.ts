import { UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtAuthGuard } from './auth.guard';
import { signToken } from './jwt.util';

process.env.JWT_SECRET = 'test-secret-test-secret-1234';

function ctx(token?: string) {
  const req: any = { headers: token ? { authorization: `Bearer ${token}` } : {} };
  return {
    req,
    context: {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => req }),
    } as any,
  };
}

function guard(account: any, isPublic = false) {
  const reflector = { getAllAndOverride: jest.fn().mockReturnValue(isPublic) } as unknown as Reflector;
  const prisma: any = { farmer: { findUnique: jest.fn().mockResolvedValue(account) } };
  return new JwtAuthGuard(reflector, prisma);
}

describe('JwtAuthGuard', () => {
  it('lets public routes through without a token', async () => {
    expect(await guard(null, true).canActivate(ctx().context)).toBe(true);
  });

  it('rejects a missing token', async () => {
    await expect(guard(null).canActivate(ctx().context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a garbage token', async () => {
    await expect(guard({ id: 'u', isSuspended: false, tokenVersion: 0 }).canActivate(ctx('nope').context))
      .rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('accepts a valid token and sets the user id', async () => {
    const { req, context } = ctx(signToken('u1', 0));
    expect(await guard({ id: 'u1', isSuspended: false, tokenVersion: 0 }).canActivate(context)).toBe(true);
    expect(req.user).toEqual({ id: 'u1' });
  });

  it('blocks suspended accounts even with a valid token', async () => {
    await expect(guard({ id: 'u1', isSuspended: true, tokenVersion: 0 }).canActivate(ctx(signToken('u1', 0)).context))
      .rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('blocks deleted accounts', async () => {
    await expect(guard(null).canActivate(ctx(signToken('u1', 0)).context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('signs out old tokens after a password change (token version bumped)', async () => {
    const oldToken = signToken('u1', 0);
    await expect(guard({ id: 'u1', isSuspended: false, tokenVersion: 1 }).canActivate(ctx(oldToken).context))
      .rejects.toBeInstanceOf(UnauthorizedException);
    expect(await guard({ id: 'u1', isSuspended: false, tokenVersion: 1 }).canActivate(ctx(signToken('u1', 1)).context)).toBe(true);
  });
});
