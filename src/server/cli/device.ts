import { randomBytes, randomInt } from "node:crypto";

import { and, eq, gt, lt } from "drizzle-orm";

import { parseUserCode, USER_CODE_ALPHABET } from "~/lib/user-code";
import type { Db } from "~/server/db";
import { apiTokens, deviceAuthorizations } from "~/server/db/schema";
import { generateToken, hashToken } from "~/server/tokens";

// `prxmpt login` follows the OAuth device authorization grant (RFC 8628):
// the CLI starts a flow and polls; the signed-in user approves on /device.

export const DEVICE_CODE_TTL_SECONDS = 600;
export const POLL_INTERVAL_SECONDS = 5;

const newUserCode = () =>
  Array.from(
    { length: 8 },
    () => USER_CODE_ALPHABET[randomInt(USER_CODE_ALPHABET.length)],
  ).join("");

/** The host name the CLI reported, made safe to show and store. */
export function cleanDeviceName(name: string) {
  return (
    name
      .replace(/\p{Cc}/gu, "")
      .trim()
      .slice(0, 48)
      .trim() || "unknown device"
  );
}

export async function startDeviceFlow(db: Db, deviceName: string) {
  // Old rows carry no meaning once expired; keep a day for debugging.
  await db
    .delete(deviceAuthorizations)
    .where(
      lt(deviceAuthorizations.expiresAt, new Date(Date.now() - 86_400_000)),
    );

  const deviceCode = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + DEVICE_CODE_TTL_SECONDS * 1000);
  for (;;) {
    const userCode = newUserCode();
    const inserted = await db
      .insert(deviceAuthorizations)
      .values({
        deviceCodeHash: hashToken(deviceCode),
        userCode,
        deviceName: cleanDeviceName(deviceName),
        expiresAt,
      })
      .onConflictDoNothing({ target: deviceAuthorizations.userCode })
      .returning({ id: deviceAuthorizations.id });
    if (inserted.length > 0) return { deviceCode, userCode };
  }
}

/** A code that can still be decided. An unparseable code matches nothing. */
const live = (userCode: string) =>
  and(
    eq(deviceAuthorizations.userCode, parseUserCode(userCode) ?? ""),
    eq(deviceAuthorizations.status, "pending"),
    gt(deviceAuthorizations.expiresAt, new Date()),
  );

/** A pending, unexpired code, for the approval page. */
export async function findPending(db: Db, userCode: string) {
  const [row] = await db
    .select({ deviceName: deviceAuthorizations.deviceName })
    .from(deviceAuthorizations)
    .where(live(userCode));
  return row ?? null;
}

/** Approves or denies a pending code; false if there was none to decide. */
export async function decide(
  db: Db,
  {
    userCode,
    userId,
    approve,
  }: {
    userCode: string;
    userId: string;
    approve: boolean;
  },
) {
  const rows = await db
    .update(deviceAuthorizations)
    .set({ status: approve ? "approved" : "denied", userId })
    .where(live(userCode))
    .returning({ id: deviceAuthorizations.id });
  return rows.length > 0;
}

export type Exchange =
  | { ok: true; token: string }
  | {
      ok: false;
      error:
        | "authorization_pending"
        | "access_denied"
        | "expired_token"
        | "invalid_grant";
    };

/**
 * Trades an approved device code for a new API token. The update that marks
 * the code used is the only way to get a token, so it happens at most once.
 */
export async function exchange(db: Db, deviceCode: string): Promise<Exchange> {
  return db.transaction(async (tx) => {
    const hash = hashToken(deviceCode);
    const [claimed] = await tx
      .update(deviceAuthorizations)
      .set({ status: "used" })
      .where(
        and(
          eq(deviceAuthorizations.deviceCodeHash, hash),
          eq(deviceAuthorizations.status, "approved"),
          gt(deviceAuthorizations.expiresAt, new Date()),
        ),
      )
      .returning({
        id: deviceAuthorizations.id,
        userId: deviceAuthorizations.userId,
        deviceName: deviceAuthorizations.deviceName,
      });

    if (claimed?.userId) {
      const { token, hash: tokenHash } = generateToken();
      const [row] = await tx
        .insert(apiTokens)
        .values({
          userId: claimed.userId,
          name: `prxmpt CLI on ${claimed.deviceName}`,
          tokenHash,
        })
        .returning({ id: apiTokens.id });
      await tx
        .update(deviceAuthorizations)
        .set({ tokenId: row!.id })
        .where(eq(deviceAuthorizations.id, claimed.id));
      return { ok: true, token };
    }

    const [row] = await tx
      .select({
        status: deviceAuthorizations.status,
        expiresAt: deviceAuthorizations.expiresAt,
      })
      .from(deviceAuthorizations)
      .where(eq(deviceAuthorizations.deviceCodeHash, hash));
    if (!row || row.status === "used")
      return { ok: false, error: "invalid_grant" };
    if (row.status === "denied") return { ok: false, error: "access_denied" };
    if (row.expiresAt <= new Date())
      return { ok: false, error: "expired_token" };
    return { ok: false, error: "authorization_pending" };
  });
}
