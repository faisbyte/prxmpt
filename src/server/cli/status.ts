import { and, eq } from "drizzle-orm";

import type { StatusResponse } from "~/lib/cli-api";
import { localDateOf } from "~/lib/dates";
import type { Db } from "~/server/db";
import { apiTokens, dailyActivity, sources, users } from "~/server/db/schema";

export async function cliStatus(
  db: Db,
  { userId, tokenId }: { userId: string; tokenId: string },
  now = new Date(),
): Promise<StatusResponse | null> {
  const [user] = await db
    .select({ handle: users.handle, timezone: users.timezone })
    .from(users)
    .where(eq(users.id, userId));
  const [token] = await db
    .select({ name: apiTokens.name })
    .from(apiTokens)
    .where(eq(apiTokens.id, tokenId));
  if (!user || !token) return null;

  const today = localDateOf(now, user.timezone);
  const rows = await db
    .select({
      kind: sources.kind,
      label: sources.label,
      lastSyncedAt: sources.lastSyncedAt,
      day: dailyActivity,
    })
    .from(sources)
    .leftJoin(
      dailyActivity,
      and(
        eq(dailyActivity.sourceId, sources.id),
        eq(dailyActivity.localDate, today),
      ),
    )
    .where(eq(sources.userId, userId))
    .orderBy(sources.kind);

  return {
    handle: user.handle,
    timezone: user.timezone,
    today,
    token: token.name,
    sources: rows.map(({ kind, label, lastSyncedAt, day }) => ({
      kind,
      label,
      lastEventAt: lastSyncedAt?.toISOString() ?? null,
      today: {
        prompts: (day?.prompts_substantive ?? 0) + (day?.prompts_short ?? 0),
        agentMinutes: day?.agent_active_min ?? 0,
        sessions: day?.agent_sessions ?? 0,
        toolCalls: day?.tool_calls ?? 0,
      },
    })),
  };
}
