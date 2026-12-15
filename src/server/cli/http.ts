import { SpanStatusCode } from "@opentelemetry/api";

import { db } from "~/server/db";
import { readBody, TooLarge } from "~/server/ingest/http";
import { takeRateLimit } from "~/server/ingest/rate-limit";
import { errorSummary, inSpan } from "~/server/telemetry";
import { authenticateToken } from "~/server/tokens";

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status });

/** A year of backfilled days is about 150 KB. */
const MAX_BODY_BYTES = 1024 * 1024;

/**
 * Reads a JSON body, or null when it isn't JSON. A body over the limit
 * throws TooLarge, which cliRoute turns into a 413.
 */
export async function readJson(req: Request): Promise<unknown> {
  const body = await readBody(req, MAX_BODY_BYTES);
  try {
    return JSON.parse(body.toString("utf8")) as unknown;
  } catch {
    return null;
  }
}

/**
 * Wraps a CLI route in a span. Unexpected errors become a bare 500 and are
 * logged by name only, as in ingest: their messages can quote the body.
 */
export function cliRoute(
  name: string,
  handler: () => Promise<Response>,
): Promise<Response> {
  return inSpan(`cli ${name}`, {}, async (span) => {
    let res: Response;
    try {
      res = await handler();
    } catch (e) {
      if (e instanceof TooLarge) {
        res = json({ message: "Body too large." }, 413);
      } else {
        console.error("CLI request failed", {
          route: name,
          error: errorSummary(e),
        });
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: errorSummary(e),
        });
        res = json({ message: "Request failed." }, 500);
      }
    }
    span.setAttribute("http.response.status_code", res.status);
    return res;
  });
}

/** Like cliRoute, for routes that need an API token. */
export function tokenRoute(
  name: string,
  req: Request,
  handler: (auth: { userId: string; tokenId: string }) => Promise<Response>,
): Promise<Response> {
  return cliRoute(name, async () => {
    const auth = await authenticateToken(db, req.headers.get("authorization"));
    if (!auth) {
      return json(
        { message: "Missing, unknown or revoked token. Run prxmpt login." },
        401,
      );
    }
    const limit = await takeRateLimit(db, auth.tokenId);
    if (!limit.allowed) {
      return Response.json(
        { message: "Too many requests for this token." },
        {
          status: 429,
          headers: { "retry-after": String(limit.retryAfterSeconds) },
        },
      );
    }
    return handler(auth);
  });
}
