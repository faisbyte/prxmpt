import { TRPCError } from "@trpc/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { apiTokens } from "~/server/db/schema";
import { generateToken } from "~/server/tokens";

export const tokensRouter = createTRPCRouter({
  list: protectedProcedure.query(({ ctx }) =>
    ctx.db
      .select({
        id: apiTokens.id,
        name: apiTokens.name,
        createdAt: apiTokens.createdAt,
        lastUsedAt: apiTokens.lastUsedAt,
        revokedAt: apiTokens.revokedAt,
      })
      .from(apiTokens)
      .where(eq(apiTokens.userId, ctx.session.user.id))
      .orderBy(desc(apiTokens.createdAt)),
  ),

  create: protectedProcedure
    .input(z.object({ name: z.string().trim().min(1).max(64) }))
    .mutation(async ({ ctx, input }) => {
      const { token, hash } = generateToken();
      const [row] = await ctx.db
        .insert(apiTokens)
        .values({
          userId: ctx.session.user.id,
          name: input.name,
          tokenHash: hash,
        })
        .returning({ id: apiTokens.id });
      return { id: row!.id, token };
    }),

  revoke: protectedProcedure
    .input(z.object({ id: z.uuid() }))
    .mutation(async ({ ctx, input }) => {
      const revoked = await ctx.db
        .update(apiTokens)
        .set({ revokedAt: sql`coalesce(${apiTokens.revokedAt}, now())` })
        .where(
          and(
            eq(apiTokens.id, input.id),
            eq(apiTokens.userId, ctx.session.user.id),
          ),
        )
        .returning({ id: apiTokens.id });
      if (revoked.length === 0) throw new TRPCError({ code: "NOT_FOUND" });
    }),
});
