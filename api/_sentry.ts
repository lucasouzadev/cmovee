// Sentry for the Vercel Functions (project cmovee-api). Errors, tracing and logs, never the e-mail,
// mission title, place or request body: same scrubbers as the web app. Without SENTRY_DSN nothing starts.
import * as Sentry from '@sentry/node';
import { appEnvFrom, NO_DATA_COLLECTION, keepBreadcrumb, scrubBreadcrumb, scrubLog, scrubSentryEvent, scrubSpan } from '../src/lib/observability/privacy.js';

const dsn = process.env.SENTRY_DSN;
const environment = appEnvFrom(process.env.VERCEL_ENV);
if (dsn) {
  Sentry.init({
    dsn,
    environment,
    release: process.env.SENTRY_RELEASE ?? `cmovee-api@${(process.env.VERCEL_GIT_COMMIT_SHA ?? 'local').slice(0, 7)}`,
    dataCollection: { ...NO_DATA_COLLECTION, httpBodies: [] },
    tracesSampleRate: environment === 'production' ? 0.2 : 1,
    maxBreadcrumbs: 20,
    beforeBreadcrumb: (b) => (keepBreadcrumb(b) ? scrubBreadcrumb(b) : null),
    beforeSend: (event) => scrubSentryEvent(event),
    beforeSendSpan: (span) => scrubSpan(span),
    beforeSendLog: (log) => scrubLog(log),
  });
}

/** A handled failure with a fixed code and only numbers or enums as tags (never the address or content). */
export function report(code: string, tags: Record<string, string | number> = {}): void {
  if (!dsn) return;
  Sentry.logger.warn(code, tags);
  // One issue per code (otherwise every report would group under this function).
  Sentry.captureMessage(code, { level: 'warning', fingerprint: [code], tags: { error_code: code, ...tags } });
}

/** Runs the handler, reports a crash and flushes before Vercel freezes the function. */
export function withSentry<A extends unknown[]>(name: string, handler: (...args: A) => Promise<unknown>) {
  return async (...args: A): Promise<void> => {
    if (!dsn) { await handler(...args); return; }
    try {
      await Sentry.startSpan({ name, op: 'function' }, () => handler(...args));
    } catch (err) {
      Sentry.captureException(err, { tags: { error_code: `${name}_crash` } });
      throw err;
    } finally {
      await Sentry.flush(2000);
    }
  };
}
