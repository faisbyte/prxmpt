import { z } from "zod";

/** Top-level paths the app uses or may use, so they can't be handles. */
const RESERVED_HANDLES = new Set([
  "about",
  "admin",
  "api",
  "auth",
  "badge",
  "docs",
  "explore",
  "help",
  "leaderboard",
  "login",
  "logout",
  "new",
  "onboarding",
  "privacy",
  "settings",
  "signin",
  "signout",
  "terms",
]);

export const handleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9](?:-?[a-z0-9])+$/,
    "Use 2–39 lowercase letters, digits and single hyphens, not at either end.",
  )
  .max(39, "Use at most 39 characters.")
  .refine((h) => !RESERVED_HANDLES.has(h), "That handle is reserved.");

export const timezoneSchema = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return tz.length > 0;
  } catch {
    return false;
  }
}, "Unknown time zone.");
