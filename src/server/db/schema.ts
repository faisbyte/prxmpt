import { sql } from "drizzle-orm";
import {
  index,
  pgEnum,
  pgTable,
  primaryKey,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { AdapterAccount } from "next-auth/adapters";

// Columns are camelCase in TypeScript and snake_case in Postgres (see `casing`
// in src/server/db/index.ts and drizzle.config.ts).

// Auth.js tables. Property names follow @auth/drizzle-adapter; `name` and
// `image` are the GitHub display name and avatar URL.

export const users = pgTable("users", (d) => ({
  id: d
    .text()
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: d.text(),
  email: d.text(),
  emailVerified: d.timestamp({ mode: "date", withTimezone: true }),
  image: d.text(),
  /** Public URL segment. Null until the user finishes onboarding. */
  handle: d.text().unique(),
  /** IANA time zone used to bucket events into local dates. */
  timezone: d.text().notNull().default("UTC"),
  isPublic: d.boolean().notNull().default(true),
  createdAt: d.timestamp({ withTimezone: true }).notNull().defaultNow(),
}));

export const accounts = pgTable(
  "accounts",
  (d) => ({
    userId: d
      .text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: d.text().$type<AdapterAccount["type"]>().notNull(),
    provider: d.text().notNull(),
    providerAccountId: d.text().notNull(),
    refresh_token: d.text(),
    access_token: d.text(),
    expires_at: d.integer(),
    refresh_token_expires_in: d.integer(),
    token_type: d.text(),
    scope: d.text(),
    id_token: d.text(),
    session_state: d.text(),
  }),
  (t) => [
    primaryKey({ columns: [t.provider, t.providerAccountId] }),
    index("accounts_user_id_idx").on(t.userId),
  ],
);

export const sessions = pgTable(
  "sessions",
  (d) => ({
    sessionToken: d.text().primaryKey(),
    userId: d
      .text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expires: d.timestamp({ mode: "date", withTimezone: true }).notNull(),
  }),
  (t) => [index("sessions_user_id_idx").on(t.userId)],
);

export const verificationTokens = pgTable(
  "verification_tokens",
  (d) => ({
    identifier: d.text().notNull(),
    token: d.text().notNull(),
    expires: d.timestamp({ mode: "date", withTimezone: true }).notNull(),
  }),
  (t) => [primaryKey({ columns: [t.identifier, t.token] })],
);

// Activity tables. Nothing here holds prompt text, responses, tool input,
// commands or file contents: only per-day counts.

export const sourceKind = pgEnum("source_kind", [
  "claude_code",
  "codex",
  "gemini_cli",
  "cursor",
  "chatgpt_export",
  "claude_export",
]);

export const sources = pgTable(
  "sources",
  (d) => ({
    id: d.uuid().primaryKey().defaultRandom(),
    userId: d
      .text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: sourceKind().notNull(),
    label: d.text().notNull(),
    lastSyncedAt: d.timestamp({ withTimezone: true }),
    createdAt: d.timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
  (t) => [uniqueIndex("sources_user_kind_idx").on(t.userId, t.kind)],
);

export const apiTokens = pgTable(
  "api_tokens",
  (d) => ({
    id: d.uuid().primaryKey().defaultRandom(),
    userId: d
      .text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** SHA-256 of the token, hex. The token itself is never stored. */
    tokenHash: d.text().notNull().unique(),
    name: d.text().notNull(),
    createdAt: d.timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: d.timestamp({ withTimezone: true }),
    revokedAt: d.timestamp({ withTimezone: true }),
  }),
  (t) => [index("api_tokens_user_id_idx").on(t.userId)],
);

export const dailyActivity = pgTable(
  "daily_activity",
  (d) => ({
    userId: d
      .text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sourceId: d
      .uuid()
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    localDate: d.date({ mode: "string" }).notNull(),
    prompts_substantive: d.integer().notNull().default(0),
    prompts_short: d.integer().notNull().default(0),
    agent_sessions: d.integer().notNull().default(0),
    agent_active_min: d.doublePrecision().notNull().default(0),
    tool_calls: d.integer().notNull().default(0),
    tokensIn: d.bigint({ mode: "number" }).notNull().default(0),
    tokensOut: d.bigint({ mode: "number" }).notNull().default(0),
    /** Request count per model name, e.g. {"claude-opus-5-5": 12}. */
    models: d
      .jsonb()
      .$type<Record<string, number>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    /**
     * Live OTel data has been counted into this row. Backfill only writes
     * rows where this is false, so a day is never counted from both.
     */
    fromOtel: d.boolean().notNull().default(true),
    updatedAt: d.timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
  (t) => [primaryKey({ columns: [t.userId, t.sourceId, t.localDate] })],
);

export const dailyScores = pgTable(
  "daily_scores",
  (d) => ({
    userId: d
      .text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    localDate: d.date({ mode: "string" }).notNull(),
    points: d.doublePrecision().notNull(),
    score: d.doublePrecision().notNull(),
    level: d.smallint().notNull(),
  }),
  (t) => [primaryKey({ columns: [t.userId, t.localDate] })],
);

export const userStats = pgTable("user_stats", (d) => ({
  userId: d
    .text()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  currentStreak: d.integer().notNull().default(0),
  longestStreak: d.integer().notNull().default(0),
  activeDays365: d.integer().notNull().default(0),
  lastActiveDate: d.date({ mode: "string" }),
  /** Upper score bound of levels 1–3; null where a level is empty. */
  levelCutoffs: d
    .jsonb()
    .$type<[number | null, number | null, number | null]>()
    .notNull(),
  updatedAt: d.timestamp({ withTimezone: true }).notNull().defaultNow(),
}));

/**
 * One row per OTLP log record or metric data point already counted, so a
 * replayed batch is not counted twice. `key` is a SHA-256 of the event's
 * identity (session id, sequence, timestamp, name), never of its content.
 */
export const ingestKeys = pgTable(
  "ingest_keys",
  (d) => ({
    userId: d
      .text()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sourceId: d
      .uuid()
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    key: d.text().notNull(),
    createdAt: d.timestamp({ withTimezone: true }).notNull().defaultNow(),
  }),
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

/**
 * The last event of each recent session, for tools that don't report active
 * time (Codex): the next event adds the time since this one. `key` is a SHA-256
 * of the session id. Rows idle for SESSION_MEMORY_DAYS are deleted on ingest.
 */
export const ingestSessions = pgTable(
  "ingest_sessions",
  (d) => ({
    sourceId: d
      .uuid()
      .notNull()
      .references(() => sources.id, { onDelete: "cascade" }),
    key: d.text().notNull(),
    lastEventAt: d.timestamp({ withTimezone: true }).notNull(),
  }),
  (t) => [primaryKey({ columns: [t.sourceId, t.key] })],
);

/** Fixed one-minute request window per API token, for ingest rate limiting. */
export const ingestRateLimits = pgTable("ingest_rate_limits", (d) => ({
  tokenId: d
    .uuid()
    .primaryKey()
    .references(() => apiTokens.id, { onDelete: "cascade" }),
  windowStart: d.timestamp({ withTimezone: true }).notNull(),
  count: d.integer().notNull(),
}));

export const deviceStatus = pgEnum("device_status", [
  "pending",
  "approved",
  "denied",
  "used",
]);

/**
 * `prxmpt login`: a device authorization (RFC 8628). The CLI holds the device
 * code and polls with it; the signed-in user types or follows the user code
 * and approves. An approved code is exchanged for one API token, once.
 */
export const deviceAuthorizations = pgTable("device_authorizations", (d) => ({
  id: d.uuid().primaryKey().defaultRandom(),
  /** SHA-256 of the device code, hex. The code itself is never stored. */
  deviceCodeHash: d.text().notNull().unique(),
  /** Eight letters, stored without the hyphen. */
  userCode: d.text().notNull().unique(),
  deviceName: d.text().notNull(),
  status: deviceStatus().notNull().default("pending"),
  userId: d.text().references(() => users.id, { onDelete: "cascade" }),
  tokenId: d.uuid().references(() => apiTokens.id, { onDelete: "set null" }),
  createdAt: d.timestamp({ withTimezone: true }).notNull().defaultNow(),
  expiresAt: d.timestamp({ withTimezone: true }).notNull(),
}));
