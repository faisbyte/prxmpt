import { deviceRouter } from "~/server/api/routers/device";
import { profileRouter } from "~/server/api/routers/profile";
import { sourcesRouter } from "~/server/api/routers/sources";
import { tokensRouter } from "~/server/api/routers/tokens";
import { userRouter } from "~/server/api/routers/user";
import {
  createCallerFactory,
  createTRPCRouter,
  publicProcedure,
} from "~/server/api/trpc";

export const appRouter = createTRPCRouter({
  device: deviceRouter,
  health: publicProcedure.query(() => ({ ok: true })),
  profile: profileRouter,
  sources: sourcesRouter,
  tokens: tokensRouter,
  user: userRouter,
});

export type AppRouter = typeof appRouter;

export const createCaller = createCallerFactory(appRouter);
