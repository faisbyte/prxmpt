import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { handleSchema, timezoneSchema } from "~/lib/profile";
import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { isUniqueViolation } from "~/server/db/errors";
import { users } from "~/server/db/schema";
import { recomputeUser } from "~/server/scoring/recompute";

export const userRouter = createTRPCRouter({
  setVisibility: protectedProcedure
    .input(z.object({ isPublic: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(users)
        .set(input)
        .where(eq(users.id, ctx.session.user.id));
    }),

  me: protectedProcedure.query(async ({ ctx }) => {
    const [me] = await ctx.db
      .select({
        handle: users.handle,
        timezone: users.timezone,
        isPublic: users.isPublic,
        name: users.name,
        image: users.image,
      })
      .from(users)
      .where(eq(users.id, ctx.session.user.id));
    if (!me) throw new TRPCError({ code: "UNAUTHORIZED" });
    return me;
  }),

  setProfile: protectedProcedure
    .input(z.object({ handle: handleSchema, timezone: timezoneSchema }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      try {
        await ctx.db.update(users).set(input).where(eq(users.id, userId));
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "That handle is taken.",
          });
        }
        throw error;
      }
      // "Today" depends on the time zone, so streaks may change.
      await recomputeUser(ctx.db, userId);
    }),
});
