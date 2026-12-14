import { ImageResponse } from "next/og";

import {
  SHARE_SIZE,
  ShareCard,
  shareFonts,
} from "~/app/_components/share-card";
import { localDateOf } from "~/lib/dates";
import { trackDays, trackSummary } from "~/lib/track";
import { demoProfile } from "~/server/demo/personas";

export const size = SHARE_SIZE;
export const contentType = "image/png";
export const alt = "prxmpt: your prompts above the line, your agents below it";

export default async function Image() {
  const example = demoProfile(
    "demo-agents",
    localDateOf(new Date(), "Europe/Berlin"),
  );
  const days = trackDays(example.days, example.today);

  return new ImageResponse(
    <ShareCard
      title="Your prompts above the line"
      subtitle="Your agents below it. Example year, demo data"
      days={days}
      streak={example.stats.currentStreak}
      activeDays={example.stats.activeDays365}
      agentsOnly={trackSummary(days, example.stats).agentsOnlyDays}
    />,
    { ...size, fonts: await shareFonts() },
  );
}
