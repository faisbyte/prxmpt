import { createHash, randomBytes } from "node:crypto";

import { and, eq, isNull } from "drizzle-orm";

import type { Db } from "~/server/db";
import { apiTokens } from "~/server/db/schema";

const PREFIX = "prxmpt_";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** A new random token. Show `token` to the user once; store only `hash`. */
export function generateToken(): { token: string; hash: string } {
  const token = PREFIX + randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export function parseBearer(header: string | null): string | null {
  const match = /^bearer\s+(\S+)\s*$/i.exec(header ?? "");
  return match?.[1] ?? null;
}

/** The owner of a live token from an Authorization header, or null. */
export async function authenticateToken(
  db: Db,
  authorization: string | null,
): Promise<{ userId: string; tokenId: string } | null> {
  const token = parseBearer(authorization);
  if (!token) return null;

  const [row] = await db
    .update(apiTokens)
    .set({ lastUsedAt: new Date() })
    .where(
      and(
        eq(apiTokens.tokenHash, hashToken(token)),
        isNull(apiTokens.revokedAt),
      ),
    )
    .returning({ userId: apiTokens.userId, tokenId: apiTokens.id });
  return row ?? null;
}
