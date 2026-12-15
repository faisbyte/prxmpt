import { z } from "zod";

import { formatUserCode } from "~/lib/user-code";
import {
  DEVICE_CODE_TTL_SECONDS,
  POLL_INTERVAL_SECONDS,
  startDeviceFlow,
} from "~/server/cli/device";
import { cliRoute, json, readJson } from "~/server/cli/http";
import { db } from "~/server/db";

const Body = z.object({ device_name: z.string().min(1).max(256) });

/** POST /api/cli/device/code: starts `prxmpt login`. */
export function POST(req: Request) {
  return cliRoute("device.code", async () => {
    const body = Body.safeParse(await readJson(req));
    if (!body.success) return json({ error: "invalid_request" }, 400);

    const { deviceCode, userCode } = await startDeviceFlow(
      db,
      body.data.device_name,
    );
    const page = new URL("/device", req.url).toString();
    const shown = formatUserCode(userCode);
    return json({
      device_code: deviceCode,
      user_code: shown,
      verification_uri: page,
      verification_uri_complete: `${page}?code=${shown}`,
      expires_in: DEVICE_CODE_TTL_SECONDS,
      interval: POLL_INTERVAL_SECONDS,
    });
  });
}
