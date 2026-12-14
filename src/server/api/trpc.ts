import { SpanStatusCode } from "@opentelemetry/api";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ZodError, z } from "zod";

import { auth } from "~/server/auth";
import { db } from "~/server/db";
import { errorSummary, tracer } from "~/server/telemetry";

export const createTRPCContext = async (opts: { headers: Headers }) => {
  const session = await auth();
  return { db, session, ...opts };
};

const t = initTRPC.context<typeof createTRPCContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      data: {
        ...shape.data,
        zodError:
          error.cause instanceof ZodError
            ? z.flattenError(error.cause as ZodError<Record<string, unknown>>)
            : null,
      },
    };
  },
});

export const createCallerFactory = t.createCallerFactory;
export const createTRPCRouter = t.router;

/**
 * One span per call, named after the procedure. It records the path, the
 * type and, on failure, the tRPC error code. Inputs and error messages stay
 * out because they can quote user content.
 */
const traced = t.middleware(({ path, type, next }) =>
  tracer.startActiveSpan(
    `trpc ${path}`,
    {
      attributes: {
        "rpc.system": "trpc",
        "rpc.method": path,
        "trpc.type": type,
      },
    },
    async (span) => {
      try {
        const result = await next();
        if (!result.ok) {
          span.setAttribute("trpc.code", result.error.code);
          span.setStatus({
            code: SpanStatusCode.ERROR,
            message: result.error.code,
          });
        }
        return result;
      } finally {
        span.end();
      }
    },
  ),
);

/**
 * Logs a server-side failure by path and codes only. Client errors such as
 * BAD_REQUEST or NOT_FOUND are expected and not logged. Used as the HTTP
 * handler's onError.
 */
export function logTrpcError({
  path,
  error,
}: {
  path: string | undefined;
  error: TRPCError;
}) {
  if (error.code !== "INTERNAL_SERVER_ERROR") return;
  console.error("tRPC call failed", {
    path: path ?? null,
    code: error.code,
    cause: error.cause ? errorSummary(error.cause) : null,
  });
}

export const publicProcedure = t.procedure.use(traced);

export const protectedProcedure = publicProcedure.use(({ ctx, next }) => {
  if (!ctx.session?.user) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }
  return next({
    ctx: { session: { ...ctx.session, user: ctx.session.user } },
  });
});
