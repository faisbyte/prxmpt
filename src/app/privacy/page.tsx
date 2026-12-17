import type { Metadata } from "next";
import Link from "next/link";

import { navLink, Page, PageTitle, SiteHeader } from "~/app/_components/ui";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What prxmpt stores, what it never stores, and who can see it.",
};

const STORED = [
  [
    "Per-day counts",
    "Prompts (long and short), agent sessions, active minutes, tool calls and tokens, one row per tool per day.",
  ],
  [
    "Model names",
    "How many requests went to each model that day, like claude-opus-5-5: 12.",
  ],
  [
    "Scores and streaks",
    "Worked out from the counts, so your profile and badge can be drawn.",
  ],
  [
    "Replay keys",
    "A hash of each event's session id, sequence or call id, time and name, so a resent batch isn't counted twice. No content goes into the hash.",
  ],
  [
    "Last active times",
    "When each tool last sent something, and when each recent Codex session was last active, next to a hash of its id. Codex doesn't report active minutes, so they're worked out from the time between events. A session's time is deleted once it has been idle for 30 days and Codex sends something new.",
  ],
  [
    "Your account",
    "Your GitHub name and avatar, your handle, your time zone, and token hashes. Tokens themselves are shown once and never stored.",
  ],
];

const NEVER = [
  "Prompt text",
  "Responses",
  "Tool input and parameters",
  "Commands and file contents",
  "Error messages",
  "A history of when you worked: events are counted into dates in your time zone, and only the last active times listed here are kept",
];

export default function PrivacyPage() {
  return (
    <>
      <SiteHeader>
        <Link href="/" className={navLink}>
          Home
        </Link>
      </SiteHeader>
      <Page>
        <PageTitle lead="prxmpt draws your year from counts. Everything else your exporter sends is dropped before it reaches the database.">
          What prxmpt stores
        </PageTitle>

        <div className="mt-12 grid gap-12 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <section aria-labelledby="stored">
            <h2 id="stored" className="text-xl font-semibold tracking-tight">
              Stored
            </h2>
            <dl className="mt-6 flex flex-col">
              {STORED.map(([term, detail]) => (
                <div
                  key={term}
                  className="grid gap-1 border-b border-line py-4 first:pt-0 last:border-0 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-6"
                >
                  <dt className="font-medium">{term}</dt>
                  <dd className="text-ink-2">{detail}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="never">
            <h2 id="never" className="text-xl font-semibold tracking-tight">
              Never stored
            </h2>
            <ul className="mt-6 flex flex-col gap-3 text-ink-2">
              {NEVER.map((item) => (
                <li key={item} className="flex gap-3">
                  <span
                    aria-hidden
                    className="mt-2.5 h-px w-3 shrink-0 bg-ink-3"
                  />
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-6 text-sm text-ink-2">
              The receiver reads a fixed list of attributes and ignores the
              rest, even if Claude Code is set to log prompts. A test sends
              payloads full of marker text and checks that none of it lands in
              any table.
            </p>
          </section>
        </div>

        <section aria-labelledby="dropped" className="mt-16 max-w-3xl">
          <h2 id="dropped" className="text-xl font-semibold tracking-tight">
            Sent, then dropped
          </h2>
          <div className="mt-6 flex flex-col gap-4 text-ink-2">
            <p>
              Claude Code and Codex decide what their exporters send, and it is
              more than counts. Both include your account email and the names of
              the tools they use. Codex also includes the arguments of each tool
              call, such as the commands it runs, and has no setting to leave
              them out. The prxmpt CLI turns off the command output Codex would
              otherwise send.
            </p>
            <p>
              All of that reaches the server over HTTPS and is dropped in
              memory, before anything is saved or logged. If you would rather it
              never left your computer, skip the live connection and run only
              the history upload, which works out the counts on your machine.
            </p>
          </div>
        </section>

        <section aria-labelledby="control" className="mt-16 max-w-3xl">
          <h2 id="control" className="text-xl font-semibold tracking-tight">
            Who sees it, and how to remove it
          </h2>
          <div className="mt-6 flex flex-col gap-4 text-ink-2">
            <p>
              Profiles and badges are public by default. Make yours private in
              settings and both return a 404 to everyone but you.
            </p>
            <p>
              Deleting a source in settings removes its whole history from your
              year. Revoking a token stops anything new from arriving with it.
            </p>
            <p>
              Data is self-reported: it comes from your own machine, and every
              profile and badge says so.
            </p>
          </div>
        </section>
      </Page>
    </>
  );
}
