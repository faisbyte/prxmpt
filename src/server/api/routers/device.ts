import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { createTRPCRouter, protectedProcedure } from "~/server/api/trpc";
import { decide, findPending } from "~/server/cli/device";

const userCode = z.string().trim().min(1).max(32);

export const deviceRouter = createTRPCRouter({
  /** A pending code's device name, for the approval page. */
  lookup: protectedProcedure
    .input(z.object({ userCode }))
    .query(async ({ ctx, input }) => {
      const pending = await findPending(ctx.db, input.userCode);
      if (!pending) throw new TRPCError({ code: "NOT_FOUND" });
      return pending;
    }),

  decide: protectedProcedure
    .input(z.object({ userCode, approve: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const decided = await decide(ctx.db, {
        ...input,
        userId: ctx.session.user.id,
      });
      if (!decided) throw new TRPCError({ code: "NOT_FOUND" });
    }),
});
