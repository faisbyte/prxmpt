import { eq } from "drizzle-orm";

import { tokenRoute } from "~/server/cli/http";
import { db } from "~/server/db";
import { apiTokens } from "~/server/db/schema";

/** DELETE /api/cli/token: `prxmpt disconnect` revokes its own token. */
export function DELETE(req: Request) {
  return tokenRoute("token.revoke", req, async ({ tokenId }) => {
    await db
      .update(apiTokens)
      .set({ revokedAt: new Date() })
      .where(eq(apiTokens.id, tokenId));
    return new Response(null, { status: 204 });
  });
}
