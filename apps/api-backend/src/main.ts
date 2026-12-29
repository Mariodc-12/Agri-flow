import * as dotenv from 'dotenv';
dotenv.config();

import { NestFactory } from '@nestjs/core';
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

  // Comma-separated list of allowed web origins; open only if unset (local dev).
  const origins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.enableCors(origins.length ? { origin: origins } : undefined);

  const port = Number(process.env.PORT) || 3000;
  await app.listen(port, '0.0.0.0');
  console.log(`AgriFlow Backend is running on port ${port}`);
}
bootstrap();
