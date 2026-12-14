import { randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";
import postgres from "postgres";

import { E2E_DATABASE_URL } from "../playwright.config";

export const sql = postgres(E2E_DATABASE_URL, { max: 2, onnotice: () => undefined });

/**
 * Creates a user with a live database session and puts the session cookie in
 * the browser, which is what Auth.js does after a real GitHub sign-in.
 */
export async function signIn(
  page: Page,
  user: { handle?: string | null; name?: string; timezone?: string } = {},
) {
  const id = randomUUID();
  const sessionToken = randomUUID();
  await sql`
    INSERT INTO users (id, name, handle, timezone)
    VALUES (${id}, ${user.name ?? "Test User"}, ${user.handle ?? null}, ${user.timezone ?? "UTC"})`;
  await sql`
    INSERT INTO sessions (session_token, user_id, expires)
    VALUES (${sessionToken}, ${id}, now() + interval '1 day')`;
  await page.context().addCookies([
    {
      name: "authjs.session-token",
      value: sessionToken,
      url: "http://localhost:3100",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  return { id };
}

export function uniqueHandle(prefix: string) {
  return `${prefix}-${randomUUID().slice(0, 8)}`;
}
