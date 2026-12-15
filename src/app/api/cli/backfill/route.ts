import { backfillBodySchema } from "~/lib/cli-api";
import { storeBackfill } from "~/server/cli/backfill";
import { json, readJson, tokenRoute } from "~/server/cli/http";
import { db } from "~/server/db";

/** POST /api/cli/backfill: daily counts from `prxmpt backfill`. */
export function POST(req: Request) {
  return tokenRoute("backfill", req, async ({ userId }) => {
    const body = backfillBodySchema.safeParse(await readJson(req));
    if (!body.success) {
      return json({ message: "Body doesn't match the backfill format." }, 400);
    }
    const result = await storeBackfill(db, userId, body.data);
    return "error" in result
      ? json({ message: result.error }, 400)
      : json(result);
  });
}
