import * as Sentry from '@sentry/node';
import { ArgumentsHost, Catch, HttpException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';

let enabled = false;

/** Starts Sentry only when SENTRY_DSN is set. Request bodies/headers are stripped (they carry passwords and tokens). */
export function initSentry() {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV || 'production',
    tracesSampleRate: 0,
    beforeSend(event) {
      if (event.request) {
        delete event.request.data;
        delete event.request.headers;
        delete event.request.cookies;
        delete event.request.query_string;
      }
      return event;
    },
  });
  enabled = true;
}

/** Reports unexpected (non-4xx) errors, then lets Nest respond as usual. */
@Catch()
export class SentryExceptionFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const isClientError = exception instanceof HttpException && exception.getStatus() < 500;
    if (enabled && !isClientError) Sentry.captureException(exception);
    super.catch(exception, host);
  }
}
