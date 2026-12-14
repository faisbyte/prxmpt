import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

import { E2E_DATABASE_URL } from "../playwright.config";

export default async function globalSetup() {
  const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => undefined });
  await sql`DROP SCHEMA IF EXISTS public CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`CREATE SCHEMA public`;
  await migrate(drizzle(sql), { migrationsFolder: "drizzle" });
  await sql.end();
}
