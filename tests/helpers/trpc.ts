import { createCaller } from "~/server/api/root";
import { db } from "~/server/db";

/** A tRPC caller signed in as `userId`, or anonymous when null. */
export function callerFor(userId: string | null) {
  return createCaller({
    db,
    headers: new Headers(),
    session: userId
      ? {
          user: { id: userId },
          expires: new Date(Date.now() + 86_400_000).toISOString(),
        }
      : null,
  });
}
