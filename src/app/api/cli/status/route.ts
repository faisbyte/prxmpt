import { json, tokenRoute } from "~/server/cli/http";
import { cliStatus } from "~/server/cli/status";
import { db } from "~/server/db";

/** GET /api/cli/status: what `prxmpt status` shows. */
export function GET(req: Request) {
  return tokenRoute("status", req, async (auth) => {
    const status = await cliStatus(db, auth);
    return status ? json(status) : json({ message: "Unknown user." }, 401);
  });
}
