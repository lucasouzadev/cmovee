// Sentry for the web app and the Capacitor WebView: errors, tracing and logs. No replay, no PII, no console capture.
import * as Sentry from '@sentry/svelte';
import { APP_ENV, RELEASE, SENTRY_DSN, TRACES_SAMPLE_RATE } from './config';
import { NO_DATA_COLLECTION, keepBreadcrumb, scrubBreadcrumb, scrubLog, scrubSentryEvent, scrubSpan } from './privacy';

export function initSentry(): void {
  if (!SENTRY_DSN) return;
  Sentry.init({
    dsn: SENTRY_DSN,
    environment: APP_ENV,
    release: RELEASE,
    dataCollection: { ...NO_DATA_COLLECTION, httpBodies: [] },
    tracesSampleRate: TRACES_SAMPLE_RATE,
    // Only our own functions (/api) get trace headers; never the map or weather hosts.
    tracePropagationTargets: [/^\/api\//],
    maxBreadcrumbs: 30,
    beforeBreadcrumb: (b) => (keepBreadcrumb(b) ? scrubBreadcrumb(b) : null),
    beforeSend: (event) => scrubSentryEvent(event),
    beforeSendSpan: (span) => scrubSpan(span),
    beforeSendLog: (log) => scrubLog(log)
  });
}

/** Structured logs with fixed messages (never interpolated text). */
export const log = {
  info: (message: string, attributes?: Record<string, string | number | boolean>) =>
    SENTRY_DSN && Sentry.logger.info(message, attributes),
  warn: (message: string, attributes?: Record<string, string | number | boolean>) =>
    SENTRY_DSN && Sentry.logger.warn(message, attributes),
  error: (message: string, attributes?: Record<string, string | number | boolean>) =>
    SENTRY_DSN && Sentry.logger.error(message, attributes)
};

/** A handled failure: the error goes out redacted (`beforeSend`), tagged with a fixed code. */
export function captureError(code: string, err: unknown): void {
  if (!SENTRY_DSN) return;
  Sentry.captureException(err, { tags: { error_code: code } });
}
