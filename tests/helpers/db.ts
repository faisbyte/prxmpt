import { sql } from "drizzle-orm";

import { db } from "~/server/db";

/** Empties every table in the public schema. Call in beforeEach. */
export async function resetDb() {
  const rows = await db.execute<{ tablename: string }>(
    sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
  );
  if (rows.length === 0) return;
  const list = rows.map((r) => `"${r.tablename}"`).join(", ");
  await db.execute(sql.raw(`TRUNCATE ${list} RESTART IDENTITY CASCADE`));
}

/** Every row of every table, as JSON text. Used to prove what is not stored. */
export async function dumpAllRows(): Promise<string> {
  const tables = await db.execute<{ tablename: string }>(
    sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
  );
  const parts: string[] = [];
  for (const { tablename } of tables) {
    const rows = await db.execute<{ row: string }>(
      sql.raw(`SELECT row_to_json(t)::text AS row FROM "${tablename}" t`),
    );
    parts.push(...rows.map((r) => r.row));
  }
  return parts.join("\n");
}
