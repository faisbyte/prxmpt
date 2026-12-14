import { TRPCError } from "@trpc/server";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { SiteHeader } from "~/app/_components/ui";
import { plural } from "~/lib/format";
import { auth } from "~/server/auth";
import { api } from "~/trpc/server";

import { Heatmap, HeatmapLegend, HeatmapTable } from "./heatmap";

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
  const { user } = await loadProfile((await params).handle);
  return {
    title: user.name ?? `@${user.handle}`,
    description: `How much @${user.handle} uses AI chat and coding agents, day by day. Self-reported.`,
  };
}

function Stat({
  label,
  value,
  testId,
}: {
  label: string;
  value: string;
  testId: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd data-testid={testId} className="font-mono text-2xl tabular-nums">
        {value}
      </dd>
    </div>
  );
}

export default async function ProfilePage({ params }: Props) {
  const [{ user, today, days, stats }, session] = await Promise.all([
    loadProfile((await params).handle),
    auth(),
  ]);

  return (
    <>
      <SiteHeader>
        {session ? (
          <Link href="/settings" className="hover:text-ink">
            Settings
          </Link>
        ) : (
          <Link href="/" className="hover:text-ink">
            Make your own
          </Link>
        )}
      </SiteHeader>

      <main className="mx-auto max-w-5xl px-6 py-12">
        <header className="flex items-center gap-4">
          {user.image && (
            <Image
              src={user.image}
              alt=""
              width={64}
              height={64}
              className="rounded-full border border-line"
            />
          )}
          <div>
            <h1 className="text-3xl font-medium tracking-tight">
              {user.name ?? `@${user.handle}`}
            </h1>
            <p className="mt-1 font-mono text-sm text-ink-2">@{user.handle}</p>
          </div>
        </header>

        <dl className="mt-10 grid grid-cols-3 gap-6 sm:max-w-xl">
          <Stat
            label="Current streak"
            value={plural(stats.currentStreak, "day")}
            testId="current-streak"
          />
          <Stat
            label="Longest streak"
            value={plural(stats.longestStreak, "day")}
            testId="longest-streak"
          />
          <Stat
            label="Active days"
            value={stats.activeDays365.toLocaleString("en-US")}
            testId="active-days"
          />
        </dl>

        <section className="mt-8 rounded-2xl border border-line bg-card p-6">
          <h2 className="mb-4 text-sm text-ink-2">Last 365 days</h2>
          <Heatmap today={today} days={days} />
          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-ink-3">
              Self-reported from {user.name ?? `@${user.handle}`}&apos;s own
              telemetry. Shades are relative to their own active days.
            </p>
            <HeatmapLegend />
          </div>
          <HeatmapTable days={days} />
        </section>
      </main>
    </>
  );
}
