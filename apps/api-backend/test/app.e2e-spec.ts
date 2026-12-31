import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import helmet from 'helmet';
import request from 'supertest';
import { HealthController } from '../src/health.controller';
import { JwtAuthGuard } from '../src/auth/auth.guard';
import { PrismaService } from '../src/prisma/prisma.service';
import { signToken } from '../src/auth/jwt.util';
import { Controller, Get } from '@nestjs/common';

@Controller('private')
class PrivateController {
  @Get() secret() { return { secret: true }; }
}

/** HTTP-level checks of the global guards, health checks and security headers (no database needed). */
describe('API (e2e, no database)', () => {
  let app: INestApplication;
  const prisma = { $queryRaw: jest.fn().mockResolvedValue([1]), farmer: { findUnique: jest.fn() } };

  beforeAll(async () => {
    process.env.JWT_SECRET = 'x'.repeat(24);
    const mod = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 1000 }])],
      controllers: [HealthController, PrivateController],
      providers: [
        { provide: PrismaService, useValue: prisma },
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
      ],
    }).compile();
    app = mod.createNestApplication();
    app.use(helmet());
    await app.init();
  });
  afterAll(() => app.close());

  it('health is public and sends security headers', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('readiness reports database down as 503', async () => {
    await request(app.getHttpServer()).get('/health/ready').expect(200);
    prisma.$queryRaw.mockRejectedValueOnce(new Error('down'));
    await request(app.getHttpServer()).get('/health/ready').expect(503);
  });

  it('private routes reject missing or bad tokens', async () => {
    await request(app.getHttpServer()).get('/private').expect(401);
    await request(app.getHttpServer()).get('/private').set('Authorization', 'Bearer nonsense').expect(401);
  });

  it('accepts a valid token, but not for suspended accounts or after a password change', async () => {
    const token = signToken('u1', 0);
    prisma.farmer.findUnique.mockResolvedValue({ id: 'u1', isSuspended: false, tokenVersion: 0 });
    await request(app.getHttpServer()).get('/private').set('Authorization', `Bearer ${token}`).expect(200);
    prisma.farmer.findUnique.mockResolvedValue({ id: 'u1', isSuspended: true, tokenVersion: 0 });
    await request(app.getHttpServer()).get('/private').set('Authorization', `Bearer ${token}`).expect(401);
    prisma.farmer.findUnique.mockResolvedValue({ id: 'u1', isSuspended: false, tokenVersion: 1 });
    await request(app.getHttpServer()).get('/private').set('Authorization', `Bearer ${token}`).expect(401);
  });
});
