"use client";

import { useRef } from "react";

import type { IsoDate } from "~/lib/dates";

import { YearOverview } from "./year-overview";
import { YearScroll, type YearDay, type YearScrollHandle } from "./year-scroll";

/**
 * A profile's year, twice: all of it at once, then every day down the page.
 * `children` sit beside the newest days.
 */
export function ProfileYear({
  today,
  days,
  name,
  skipTo,
  children,
}: {
  today: IsoDate;
  days: YearDay[];
  name: string;
  skipTo: string;
  children: React.ReactNode;
}) {
  const long = useRef<YearScrollHandle>(null);
  return (
    <>
      <YearOverview
        today={today}
        days={days}
        label={`${name}'s activity by day`}
        onOpen={(index) => long.current?.goTo(index)}
      />
      {days.length > 0 && (
        <section aria-labelledby="days" className="mt-16 lg:mt-28">
          <h2 id="days" className="sr-only">
            Prompts and agent minutes, day by day
          </h2>
          <p aria-hidden className="profile-sides sides display">
            <span className="text-you">Prompts</span>
            <span className="text-agents">Agent minutes</span>
          </p>
          <div className="lg:mt-6">
            <YearScroll
              ref={long}
              today={today}
              days={days}
              label={`${name}'s year, day by day`}
              skipTo={skipTo}
            >
              {children}
            </YearScroll>
          </div>
        </section>
      )}
    </>
  );
}
