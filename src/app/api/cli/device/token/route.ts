import { z } from "zod";

import { exchange } from "~/server/cli/device";
import { cliRoute, json, readJson } from "~/server/cli/http";
import { db } from "~/server/db";

const Body = z.object({ device_code: z.string().min(1).max(256) });

/** POST /api/cli/device/token: the CLI polls here until the user decides. */
export function POST(req: Request) {
  return cliRoute("device.token", async () => {
    const body = Body.safeParse(await readJson(req));
    if (!body.success) return json({ error: "invalid_request" }, 400);

    const result = await exchange(db, body.data.device_code);
    return result.ok
      ? json({ access_token: result.token, token_type: "bearer" })
      : json({ error: result.error }, 400);
  });
}
