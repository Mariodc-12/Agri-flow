import * as dotenv from 'dotenv';
dotenv.config();

import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { initSentry, SentryExceptionFilter } from './sentry';
import { HttpAdapterHost } from '@nestjs/core';

async function bootstrap() {
  initSentry();
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
    throw new Error('JWT_SECRET must be set (at least 16 characters).');
  }
  const app = await NestFactory.create(AppModule, { rawBody: true });

  app.useGlobalFilters(new SentryExceptionFilter(app.get(HttpAdapterHost).httpAdapter));

  // Render sits behind a proxy: trust it so rate limiting sees real client IPs.
  (app as any).set('trust proxy', 1);

  // Security headers (HSTS, no-sniff, frame denial, ...). The API serves JSON only, so a strict CSP is safe.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  // Allowed web origins: CORS_ORIGINS (comma-separated), else the site named by PAYMENT_RETURN_URL.
  // Only wide open in local development (no NODE_ENV=production and nothing configured).
  const origins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/$/, ''))
    .filter(Boolean);
  if (!origins.length && process.env.PAYMENT_RETURN_URL) {
    try { origins.push(new URL(process.env.PAYMENT_RETURN_URL).origin); } catch { /* ignore bad URL */ }
  }
  if (origins.length) app.enableCors({ origin: origins, maxAge: 600 });
  else if (process.env.NODE_ENV === 'production') {
    console.warn('CORS_ORIGINS is not set: browsers from other sites are blocked. Set CORS_ORIGINS on the API.');
    app.enableCors({ origin: false });
  } else app.enableCors();

  const port = Number(process.env.PORT) || 3000;
  await app.listen(port, '0.0.0.0');
  console.log(`AgriFlow Backend is running on port ${port}`);
}
bootstrap();
