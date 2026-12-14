import {
  SpanStatusCode,
  trace,
  type Attributes,
  type Span,
} from "@opentelemetry/api";

/**
 * The app's own tracing. Spans carry only attributes we set by hand: never
 * request bodies, event attributes or error messages, since those can quote
 * user content. `recordException` is not used for the same reason.
 */
export const tracer = trace.getTracer("ai-usage");

/** An error's class name and code, without its message or stack. */
export function errorSummary(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" || typeof code === "number"
    ? `${error.name} (${code})`
    : error.name;
}

export function inSpan<T>(
  name: string,
  attributes: Attributes,
  fn: (span: Span) => Promise<T>,
): Promise<T> {
  return tracer.startActiveSpan(name, { attributes }, async (span) => {
    try {
      return await fn(span);
    } catch (error) {
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: errorSummary(error),
      });
      throw error;
    } finally {
      span.end();
    }
  });
}
