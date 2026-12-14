import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";

import {
  SHARE_SIZE,
  ShareCard,
  shareFonts,
} from "~/app/_components/share-card";
import { trackDays, trackSummary } from "~/lib/track";
import { db } from "~/server/db";
import { getProfile } from "~/server/profile";

export const size = SHARE_SIZE;
export const contentType = "image/png";
export const alt = "A year of AI activity on prxmpt";

export default async function Image({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const profile = await getProfile(db, (await params).handle, null);
  if (!profile) notFound();
  const days = trackDays(profile.days, profile.today);

  return new ImageResponse(
    <ShareCard
      title={profile.user.name ?? `@${profile.user.handle}`}
      subtitle={`@${profile.user.handle}, last 365 days`}
      days={days}
      streak={profile.stats.currentStreak}
      activeDays={profile.stats.activeDays365}
      agentsOnly={trackSummary(days, profile.stats).agentsOnlyDays}
    />,
    { ...size, fonts: await shareFonts() },
  );
}
