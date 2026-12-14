import { index, pgTable, primaryKey } from "drizzle-orm/pg-core";
import type { AdapterAccount } from "next-auth/adapters";

// Auth.js tables. Column names follow @auth/drizzle-adapter.

export const users = pgTable("users", (d) => ({
  id: d
    .text()
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: d.text(),
  email: d.text(),
  emailVerified: d.timestamp({ mode: "date", withTimezone: true }),
  image: d.text(),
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
