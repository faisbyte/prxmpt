import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { createTRPCRouter, publicProcedure } from "~/server/api/trpc";
import { getProfile } from "~/server/profile";

export const profileRouter = createTRPCRouter({
  byHandle: publicProcedure
    .input(z.object({ handle: z.string().max(39) }))
    .query(async ({ ctx, input }) => {
      const profile = await getProfile(
        ctx.db,
        input.handle,
        ctx.session?.user.id ?? null,
      );
      if (!profile) throw new TRPCError({ code: "NOT_FOUND" });
      return profile;
    }),
});
