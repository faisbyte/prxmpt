import { TRPCError } from "@trpc/server";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { CopyButton } from "~/app/_components/copy-button";
import { TrackView } from "~/app/_components/track-view";
import {
  buttonSecondary,
  navLink,
  Page,
  SiteHeader,
} from "~/app/_components/ui";
import { plural, sourceTag } from "~/lib/format";
import { sourceTotals } from "~/lib/source-totals";
import { trackDays, trackSummary } from "~/lib/track";
import { auth } from "~/server/auth";
import { requestOrigin } from "~/server/origin";
import { api } from "~/trpc/server";

import { DayTable } from "./day-table";
import { ModelList } from "./model-list";

type Props = { params: Promise<{ handle: string }> };

const loadProfile = cache(async (handle: string) => {
  try {
    return await api.profile.byHandle({ handle });
  } catch (e) {
    if (e instanceof TRPCError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { user, stats } = await loadProfile((await params).handle);
  const streak =
    stats.currentStreak > 0
      ? `${plural(stats.currentStreak, "day")} streak`
      : "No current streak";
  return {
    title: user.name ?? `@${user.handle}`,
    description: `${streak}, ${plural(stats.activeDays365, "active day")} in the last year. A self-reported year of AI work by @${user.handle}.`,
  };
}

function Stat({
  label,
  value,
  unit,
  testId,
  hero = false,
  className = "",
}: {
  label: string;
  value: number;
  unit?: [string, string];
  testId: string;
  hero?: boolean;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd data-testid={testId} className="flex items-baseline gap-1.5">
        <span
          className={`font-semibold tracking-tight wide ${hero ? "text-5xl sm:text-6xl" : "text-3xl"}`}
        >
          {value.toLocaleString("en-US")}
        </span>
        {unit && (
          <span className="text-sm text-ink-2">
            {" "}
            {value === 1 ? unit[0] : unit[1]}
          </span>
        )}
      </dd>
    </div>
  );
}

export default async function ProfilePage({ params }: Props) {
  const handle = (await params).handle;
  const [profile, session, origin] = await Promise.all([
    loadProfile(handle),
    auth(),
    requestOrigin(),
  ]);
  const { user, today, days, stats, models } = profile;
  const me = session ? await api.user.me() : null;
  const isOwner = me?.handle === user.handle;
  const displayName = user.name ?? `@${user.handle}`;
  const summary = trackSummary(trackDays(days, today), stats);
  const sources = sourceTotals(days);

  return (
    <>
      <SiteHeader>
        {session ? (
          <Link href="/settings" className={navLink}>
            Settings
          </Link>
        ) : (
          <Link href="/signin" className={navLink}>
            Make your own
          </Link>
        )}
      </SiteHeader>

      <Page>
        <header className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {user.image && (
              <Image
                src={user.image}
                alt=""
                width={56}
                height={56}
                className="rounded-full border border-line"
              />
            )}
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-semibold tracking-tight wide sm:text-3xl">
                {displayName}
              </h1>
              <p className="mt-0.5 text-sm text-ink-2">
                @{user.handle}, self-reported
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <CopyButton
              text={`${origin}/${user.handle}`}
              label="Copy link"
              className={buttonSecondary}
            />
            {isOwner && (
              <Link href="/settings#badge" className={buttonSecondary}>
                Add the badge to a README
              </Link>
            )}
          </div>
        </header>

        <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-8 sm:mt-12 sm:flex sm:items-end sm:gap-12">
          <Stat
            hero
            className="col-span-2 sm:col-span-1"
            label="Current streak"
            value={stats.currentStreak}
            unit={["day", "days"]}
            testId="current-streak"
          />
          <Stat
            label="Longest streak"
            value={stats.longestStreak}
            unit={["day", "days"]}
            testId="longest-streak"
          />
          <Stat
            label="Active days"
            value={stats.activeDays365}
            testId="active-days"
          />
          <Stat
            label="Agents alone"
            value={summary.agentsOnlyDays}
            unit={["day", "days"]}
            testId="agents-only"
          />
        </dl>

        <section
          aria-labelledby="year"
          className="mt-8 rounded-2xl border border-line bg-card p-4 sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="year" className="font-medium">
              Last 365 days
            </h2>
            <p className="text-xs text-ink-3">
              Bar heights are relative to {displayName}&apos;s own year
            </p>
          </div>
          {days.length === 0 && (
            <p className="mb-4 text-sm text-ink-2">
              {isOwner ? (
                <>
                  Nothing here yet.{" "}
                  <Link
                    href="/settings"
                    className="text-accent underline underline-offset-2"
                  >
                    Connect Claude Code or Codex
                  </Link>{" "}
                  and your first day shows up within a minute.
                </>
              ) : (
                "Nothing here yet. The first day shows up once activity arrives."
              )}
            </p>
          )}
          <TrackView
            today={today}
            days={days}
            label={`${displayName}'s activity by day`}
          />
        </section>

        <div className="mt-12 grid gap-12 md:grid-cols-2">
          <section aria-labelledby="models">
            <h2 id="models" className="mb-4 font-medium">
              Models
            </h2>
            <ModelList models={models} />
          </section>
          <section aria-labelledby="sources">
            <h2 id="sources" className="mb-4 font-medium">
              Sources
            </h2>
            {sources.length === 0 ? (
              <p className="text-sm text-ink-2">No sources yet</p>
            ) : (
              <ul className="flex flex-col">
                {sources.map((s) => (
                  <li
                    key={s.kind}
                    className="flex flex-col gap-1 border-b border-line py-3 first:pt-0 last:border-0"
                  >
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="font-mono text-sm">
                        {sourceTag(s.kind)}
                      </span>
                      <span className="text-sm text-ink-2 tabular-nums">
                        {plural(s.days, "day")}
                      </span>
                    </div>
                    <p className="text-sm text-ink-2 tabular-nums">
                      {plural(s.prompts, "prompt")},{" "}
                      {plural(s.minutes, "agent minute")},{" "}
                      {plural(s.toolCalls, "tool call")}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="mt-12">
          <DayTable days={days} />
        </div>
      </Page>
    </>
  );
}
