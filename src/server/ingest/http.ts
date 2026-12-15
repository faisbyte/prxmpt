import { gunzipSync } from "node:zlib";

import { SpanStatusCode, type Span } from "@opentelemetry/api";

import { db } from "~/server/db";
import { errorSummary, inSpan } from "~/server/telemetry";
import { authenticateToken } from "~/server/tokens";

import { parseLogs, parseMetrics } from "./parse";
import { takeRateLimit } from "./rate-limit";
import { storeEvents } from "./store";

const SIGNALS = {
  logs: {
    parse: parseLogs,
    rejectedField: "rejectedLogRecords",
    noun: "log records",
  },
  metrics: {
    parse: parseMetrics,
    rejectedField: "rejectedDataPoints",
    noun: "data points",
  },
} as const;

export type OtlpSignal = keyof typeof SIGNALS;

/** Applies to the body as sent and again after gzip decompression. */
const MAX_BODY_BYTES = 5 * 1024 * 1024;

export class TooLarge extends Error {}

/** Reads the body, stopping as soon as it passes `limit` bytes. */
export async function readBody(req: Request, limit: number): Promise<Buffer> {
  if (Number(req.headers.get("content-length") ?? 0) > limit)
    throw new TooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new TooLarge();
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

function gunzip(body: Buffer, limit: number): Buffer {
  try {
    return gunzipSync(body, { maxOutputLength: limit });
  } catch (e) {
    if (e instanceof RangeError) throw new TooLarge();
    throw e;
  }
}

const error = (status: number, message: string) =>
  Response.json({ message }, { status });

/**
 * Shared POST handler for the OTLP/HTTP logs and metrics routes. Unexpected
 * errors become a bare 500 and are logged by name only: their messages can
 * quote the payload (JSON.parse) or bound query parameters (Drizzle).
 */
export function handleOtlp(
  req: Request,
  signal: OtlpSignal,
): Promise<Response> {
  return inSpan("otlp.ingest", { "otlp.signal": signal }, async (span) => {
    let res: Response;
    try {
      res = await ingest(req, signal, span);
    } catch (e) {
      console.error("OTLP ingest failed", { signal, error: errorSummary(e) });
      span.setStatus({ code: SpanStatusCode.ERROR, message: errorSummary(e) });
      res = error(500, "Ingest failed.");
    }
    span.setAttribute("http.response.status_code", res.status);
    return res;
  });
}

async function ingest(
  req: Request,
  signal: OtlpSignal,
  span: Span,
): Promise<Response> {
  const auth = await authenticateToken(db, req.headers.get("authorization"));
  if (!auth) return error(401, "Missing, unknown or revoked API token.");

  const limit = await takeRateLimit(db, auth.tokenId);
  if (!limit.allowed) {
    return Response.json(
      {
        message:
          "Too many requests for this token. Retry after the given delay.",
      },
      {
        status: 429,
        headers: { "retry-after": String(limit.retryAfterSeconds) },
      },
    );
  }

  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    return error(
      415,
      "Only OTLP http/json is supported. Set OTEL_EXPORTER_OTLP_PROTOCOL=http/json.",
    );
  }

  let payload: unknown;
  try {
    let body = await readBody(req, MAX_BODY_BYTES);
    if (req.headers.get("content-encoding")?.toLowerCase() === "gzip") {
      body = gunzip(body, MAX_BODY_BYTES);
    }
    span.setAttribute("otlp.body_bytes", body.length);
    payload = JSON.parse(body.toString("utf8"));
  } catch (e) {
    if (e instanceof TooLarge) {
      return error(
        413,
        "Batch larger than 5 MiB, before or after decompression.",
      );
    }
    return error(400, "Body is not valid JSON.");
  }

  const { parse, rejectedField, noun } = SIGNALS[signal];
  const { events, ignored, rejected } = parse(payload);
  const { counted } = await storeEvents(db, auth.userId, events);
  span.setAttributes({
    "otlp.events_counted": counted,
    "otlp.records_ignored": ignored,
    "otlp.records_rejected": rejected,
  });

  // ExportLogsServiceResponse / ExportMetricsServiceResponse. int64 is a
  // string in OTLP/JSON.
  if (rejected === 0) return Response.json({});
  return Response.json({
    partialSuccess: {
      [rejectedField]: String(rejected),
      errorMessage: `${rejected} ${noun} rejected: invalid counts, or timestamps more than 24 hours ahead or older than 365 days.`,
    },
  });
}
