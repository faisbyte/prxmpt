import type {
  BackfillBody,
  BackfillResult,
  StatusResponse,
} from "../../src/lib/cli-api";

import { NPX_COMMAND } from "../../src/lib/cli-constants";
import type { Context } from "./context";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

/** The prxmpt server's CLI routes. */
export function api(ctx: Context, server: string, token?: string) {
  async function call<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    let res: Response;
    try {
      res = await ctx.fetch(new URL(path, server), {
        method,
        headers: {
          ...(body !== undefined && { "content-type": "application/json" }),
          ...(token && { authorization: `Bearer ${token}` }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(
        `Couldn't reach ${server}. Check the address and your connection.`,
        0,
      );
    }
    if (res.status === 204) return undefined as T;
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
      message?: string;
    };
    if (!res.ok) {
      throw new ApiError(
        res.status === 401
          ? `The saved token no longer works. Run ${NPX_COMMAND} login.`
          : (data.message ?? `${server} answered ${res.status}.`),
        res.status,
        data.error,
      );
    }
    return data as T;
  }

  return {
    startLogin: (deviceName: string) =>
      call<{
        device_code: string;
        user_code: string;
        verification_uri: string;
        verification_uri_complete: string;
        expires_in: number;
        interval: number;
      }>("POST", "/api/cli/device/code", { device_name: deviceName }),
    pollLogin: (deviceCode: string) =>
      call<{ access_token: string }>("POST", "/api/cli/device/token", {
        device_code: deviceCode,
      }),
    status: () => call<StatusResponse>("GET", "/api/cli/status"),
    backfill: (body: BackfillBody) =>
      call<BackfillResult>("POST", "/api/cli/backfill", body),
    revoke: () => call<void>("DELETE", "/api/cli/token"),
  };
}
