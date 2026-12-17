import Image from "next/image";
import Link from "next/link";

import { CopyButton } from "~/app/_components/copy-button";
import { ProfileYear } from "~/app/_components/profile-year";
import { plural, sourceTag } from "~/lib/format";
import { sourceTotals } from "~/lib/source-totals";
import { trackDays, trackSummary } from "~/lib/track";
import type { Profile } from "~/server/profile";

import { DayTable } from "./day-table";
import { ModelList } from "./model-list";

function Stat({
  label,
  value,
  testId,
}: {
  label: string;
  value: number;
  testId: string;
}) {
  return (
    <div className="flex flex-col-reverse justify-end gap-1.5">
      <dt className="text-[0.9375rem] leading-tight text-ink-2">{label}</dt>
      <dd
        data-testid={testId}
        className="text-4xl leading-none font-semibold tracking-[-0.04em] lg:text-5xl"
      >
        {value.toLocaleString("en-US")}
      </dd>
    </div>
  );
}

/** Everything under the header of a public profile. */
export function ProfileView({
  profile: { user, today, days, stats, models },
  isOwner,
  origin,
}: {
  profile: Profile;
  isOwner: boolean;
  origin: string;
}) {
  const displayName = user.name ?? `@${user.handle}`;
  const summary = trackSummary(trackDays(days, today), stats);
  const sources = sourceTotals(days);

  // The largest figure is the current streak. Between streaks it is the
  // longest one instead, and the current streak's zero moves to the row below.
  const running = stats.currentStreak > 0 || stats.longestStreak === 0;
  const streak = running ? stats.currentStreak : stats.longestStreak;
  const unit = streak === 1 ? "day" : "days";

  return (
    <main id="main" className="column pt-4 lg:pt-6">
      <div className="profile-top">
        <header className="min-w-0">
          <h1
            className="profile-name display"
            style={
              {
                "--letters": Math.max(10, displayName.length),
              } as React.CSSProperties
            }
          >
            {displayName}
          </h1>
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-lg lg:mt-7">
            {user.image && (
              <Image
                src={user.image}
                alt=""
                width={48}
                height={48}
                className="size-12"
              />
            )}
            <p>@{user.handle}, self-reported</p>
            <CopyButton
              text={`${origin}/${user.handle}`}
              label="Copy link"
              className="cursor-pointer py-2 link"
            />
            {isOwner && (
              <Link href="/settings#badge" className="link">
                Add the badge to a README
              </Link>
            )}
          </div>
        </header>

        <dl className="profile-streak">
          <dt className="text-xl leading-tight font-semibold lg:text-2xl">
            {running
              ? `${unit} in the current streak`
              : `${unit} in the longest streak`}
          </dt>
          <dd
            data-testid={running ? "current-streak" : "longest-streak"}
            style={
              {
                "--digits": Math.max(2, String(streak).length),
              } as React.CSSProperties
            }
          >
            {streak.toLocaleString("en-US")}
          </dd>
        </dl>

        {days.length === 0 ? (
          <p className="max-w-xl self-end text-2xl leading-snug tracking-tight lg:text-3xl lg:leading-snug">
            {isOwner ? (
              <>
                Nothing here yet.{" "}
                <Link href="/settings" className="font-semibold link">
                  Connect Claude Code or Codex
                </Link>{" "}
                and your first day shows up within a minute.
              </>
            ) : (
              "Nothing here yet. The first day shows up once activity arrives."
            )}
          </p>
        ) : (
          <dl className="profile-stats">
            {running ? (
              <Stat
                label="Longest streak"
                value={stats.longestStreak}
                testId="longest-streak"
              />
            ) : (
              <Stat
                label="Current streak"
                value={stats.currentStreak}
                testId="current-streak"
              />
            )}
            <Stat
              label="Active days this year"
              value={stats.activeDays365}
              testId="active-days"
            />
            <Stat
              label="Days agents worked alone"
              value={summary.agentsOnlyDays}
              testId="agents-only"
            />
          </dl>
        )}
      </div>

      <div className="mt-8 lg:mt-10">
        <ProfileYear
          today={today}
          days={days}
          name={displayName}
          skipTo="table"
        >
          <div className="profile-aside">
            <section aria-labelledby="models">
              <h2 id="models" className="mb-4 text-xl font-semibold">
                Models
              </h2>
              <ModelList models={models} />
            </section>
            <section aria-labelledby="sources">
              <h2 id="sources" className="mb-4 text-xl font-semibold">
                Sources
              </h2>
              {sources.length === 0 ? (
                <p className="text-ink-2">No sources yet</p>
              ) : (
                <ul className="flex flex-col gap-4">
                  {sources.map((s) => (
                    <li key={s.kind}>
                      <p className="flex items-baseline justify-between gap-4">
                        <span className="font-mono text-sm font-medium">
                          {sourceTag(s.kind)}
                        </span>
                        <span className="text-ink-2">
                          {plural(s.days, "day")}
                        </span>
                      </p>
                      <p className="mt-1 text-ink-2">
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
        </ProfileYear>
      </div>

      {days.length > 0 && (
        <div id="table" className="mt-16 lg:mt-0">
          <DayTable days={days} />
          <p className="mt-4 max-w-md text-ink-2">
            Bar lengths are relative to {displayName}&apos;s own year.
          </p>
        </div>
      )}
    </main>
  );
}
