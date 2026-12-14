import { randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";
import postgres from "postgres";

import { E2E_DATABASE_URL } from "../playwright.config";

export const sql = postgres(E2E_DATABASE_URL, {
  max: 2,
  onnotice: () => undefined,
});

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

/** Stores a token for `userId` the way the app does (hash only) and returns it. */
export async function createToken(userId: string) {
  const { createHash, randomBytes } = await import("node:crypto");
  const token = `aiu_${randomBytes(32).toString("base64url")}`;
  const hash = createHash("sha256").update(token).digest("hex");
  await sql`INSERT INTO api_tokens (user_id, token_hash, name) VALUES (${userId}, ${hash}, 'e2e')`;
  return token;
}

/**
 * The captured Claude Code batches, with every timestamp moved so the session
 * happened a minute ago. The server rejects events older than 365 days.
 */
export async function realBatches() {
  const { default: batches } = await import(
    "../tests/fixtures/claude-code-2.1.332.json",
    {
      with: { type: "json" },
    }
  );
  const captured = Date.parse("2026-12-14T08:48:45.000Z");
  const shiftMs = Date.now() - 60_000 - captured;
  const shift = (key: string, value: unknown): unknown => {
    if (key.endsWith("UnixNano") && typeof value === "string") {
      return String(BigInt(value) + BigInt(shiftMs) * 1_000_000n);
    }
    if (
      value !== null &&
      typeof value === "object" &&
      (value as { key?: unknown }).key === "event.timestamp"
    ) {
      const v = value as { key: string; value: { stringValue: string } };
      const at = new Date(
        Date.parse(v.value.stringValue) + shiftMs,
      ).toISOString();
      return { key: v.key, value: { stringValue: at } };
    }
    return value;
  };
  return JSON.parse(JSON.stringify(batches), shift) as {
    path: "logs" | "metrics";
    body: unknown;
  }[];
}
