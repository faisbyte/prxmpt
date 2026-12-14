import { TRPCError } from "@trpc/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";

import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { sources } from "~/server/db/schema";
import { recomputeUser } from "~/server/scoring/recompute";

export const sourcesRouter = createTRPCRouter({
  list: protectedProcedure.query(({ ctx }) =>
    ctx.db
      .select({
        id: sources.id,
        kind: sources.kind,
        label: sources.label,
        lastSyncedAt: sources.lastSyncedAt,
      })
      .from(sources)
      .where(eq(sources.userId, ctx.session.user.id))
      .orderBy(asc(sources.kind)),
  ),

  /** Deletes a source with its daily activity and dedupe keys, then rescores. */
  delete: protectedProcedure
    .input(z.object({ id: z.uuid() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      const deleted = await ctx.db
        .delete(sources)
        .where(and(eq(sources.id, input.id), eq(sources.userId, userId)))
        .returning({ id: sources.id });
      if (deleted.length === 0) throw new TRPCError({ code: "NOT_FOUND" });
      await recomputeUser(ctx.db, userId);
    }),
});
