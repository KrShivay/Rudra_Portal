import type { ErrorEvent } from "@sentry/node";

export function scrubSentryEvent(event: ErrorEvent): ErrorEvent;

export function initSentry(options: {
  service: string;
  version: string;
  dsn?: string | undefined;
  environment?: string | undefined;
  tracesSampleRate: number;
  fastify?: boolean;
}): Promise<{ close: (timeoutMs?: number) => Promise<boolean> } | undefined>;

export function reportSentryError(
  error: unknown,
  tags: { requestId?: string; code?: string; reason?: string; route?: string },
): void;
