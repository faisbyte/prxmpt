import { renderBadge } from "~/lib/badge";
import { db } from "~/server/db";
import { getProfile } from "~/server/profile";

/** GET /badge/<handle>.svg, optionally ?theme=dark. Public profiles only. */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ handle: string }> },
) {
  const file = (await params).handle;
  const profile = file.endsWith(".svg")
    ? await getProfile(db, file.slice(0, -4), null)
    : null;
  if (!profile) return new Response("Not found", { status: 404 });

  const url = new URL(req.url);
  const svg = renderBadge({
    handle: profile.user.handle,
    today: profile.today,
    levels: new Map(profile.days.map((d) => [d.date, d.level])),
    currentStreak: profile.stats.currentStreak,
    activeDays: profile.stats.activeDays365,
    site: url.host,
    theme: url.searchParams.get("theme") === "dark" ? "dark" : "light",
  });

  return new Response(svg, {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      // GitHub's image proxy also caches; an hour keeps badges reasonably fresh.
      "cache-control":
        "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
      "content-security-policy":
        "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
