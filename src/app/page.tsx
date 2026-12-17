import Link from "next/link";

import { CliCommand } from "~/app/_components/cli-command";
import { CodeBlock } from "~/app/_components/code-block";
import { TrackView } from "~/app/_components/track-view";
import {
  buttonPrimary,
  buttonSecondary,
  navLink,
  SiteHeader,
} from "~/app/_components/ui";
import { localDateOf } from "~/lib/dates";
import { shellExports } from "~/lib/setup";
import { auth, signIn } from "~/server/auth";
import { demoProfile } from "~/server/demo/personas";
import { requestOrigin } from "~/server/origin";
import {
  ACTIVE_POINTS_THRESHOLD,
  CAPS,
  SUBSTANTIVE_PROMPT_MIN_LENGTH,
  WEIGHTS,
} from "~/server/scoring/config";
import { api } from "~/trpc/server";

const SIGNAL_ROWS = [
  {
    signal: "prompts_substantive",
    what: `Prompts of ${SUBSTANTIVE_PROMPT_MIN_LENGTH} characters or more`,
  },
  {
    signal: "prompts_short",
    what: `Prompts under ${SUBSTANTIVE_PROMPT_MIN_LENGTH} characters`,
  },
  { signal: "agent_sessions", what: "Agent sessions started" },
  { signal: "agent_active_min", what: "Minutes the agent or you were active" },
  { signal: "tool_calls", what: "Tool calls the agent made" },
] as const;

const READING = [
  {
    term: "Above the line",
    detail: "Your prompts that day. Taller means more.",
    mark: (
      <svg viewBox="0 0 24 16" className="h-4 w-6" aria-hidden>
        <path
          d="M2 7h3v1H2zM7 2h3v6H7zM12 4h3v4h-3zM17 6h3v2h-3z"
          className="fill-you"
        />
        <path d="M0 8.5h24" className="stroke-line-strong" />
      </svg>
    ),
  },
  {
    term: "Below the line",
    detail:
      "Minutes your agents were active. Days with bars only below are days the agents worked without a prompt from you.",
    mark: (
      <svg viewBox="0 0 24 16" className="h-4 w-6" aria-hidden>
        <path d="M0 7.5h24" className="stroke-line-strong" />
        <path
          d="M2 8h3v5H2zM7 8h3v3H7zM12 8h3v7h-3zM17 8h3v2h-3z"
          className="fill-agents"
        />
      </svg>
    ),
  },
  {
    term: "The rule underneath",
    detail:
      "Your current streak. A lighter rule marks the longest one this year.",
    mark: (
      <svg viewBox="0 0 24 16" className="h-4 w-6" aria-hidden>
        <path d="M2 10h20v3H2z" className="fill-ink" />
      </svg>
    ),
  },
  {
    term: "The playhead",
    detail:
      "Scrub along the year with a pointer, a finger or the arrow keys to read any day.",
    mark: (
      <svg viewBox="0 0 24 16" className="h-4 w-6" aria-hidden>
        <path d="M8 0h8l-4 5z" className="fill-ink" />
        <path d="M12 4v12" className="stroke-ink" />
      </svg>
    ),
  },
];

export default async function Home() {
  const [session, origin] = await Promise.all([auth(), requestOrigin()]);
  const me = session && (await api.user.me());
  // The example is computed, not stored: the same deterministic year the
  // demo-agents profile is seeded with.
  const example = demoProfile(
    "demo-agents",
    localDateOf(new Date(), "Europe/Berlin"),
  );

  return (
    <>
      <SiteHeader>
        {me ? (
          <>
            {me.handle && (
              <Link href={`/${me.handle}`} className={navLink}>
                Your profile
              </Link>
            )}
            <Link href="/settings" className={navLink}>
              Settings
            </Link>
          </>
        ) : (
          <Link href="/signin" className={navLink}>
            Sign in
          </Link>
        )}
      </SiteHeader>

      <main id="main">
        <section className="mx-auto max-w-6xl px-4 pt-14 sm:px-6 sm:pt-20">
          <h1 className="max-w-4xl text-4xl leading-[1.05] font-semibold tracking-tight text-balance wide sm:text-6xl">
            Your prompts above the line. Your agents below it.
          </h1>
          <div className="mt-6 flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <p className="max-w-xl text-lg text-ink-2">
              prxmpt draws a year of your AI work as one track: when you worked,
              how hard, and how long your streak runs. It reads telemetry from
              Claude Code and Codex and keeps per-day counts, never your
              prompts.
            </p>
            <div className="flex flex-wrap gap-3">
              {me ? (
                <Link
                  href={me.handle ? `/${me.handle}` : "/onboarding"}
                  className={buttonPrimary}
                >
                  {me.handle ? "See your profile" : "Choose a handle"}
                </Link>
              ) : (
                <form
                  action={async () => {
                    "use server";
                    await signIn("github", { redirectTo: "/settings" });
                  }}
                >
                  <button type="submit" className={buttonPrimary}>
                    Sign in with GitHub
                  </button>
                </form>
              )}
              <a href="#reading" className={buttonSecondary}>
                How to read it
              </a>
            </div>
          </div>

          <figure className="mt-12 rounded-2xl border border-line bg-card p-4 sm:p-6">
            <figcaption className="mb-6 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <span className="font-medium">
                {example.user.name}, last 365 days
              </span>
              <span className="text-sm text-ink-3">
                Example year, generated demo data
              </span>
            </figcaption>
            <TrackView
              today={example.today}
              days={example.days}
              label="Example year of activity by day"
            />
          </figure>
        </section>

        <section
          id="reading"
          className="mx-auto mt-24 grid max-w-6xl scroll-mt-8 gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
        >
          <h2 className="text-2xl font-semibold tracking-tight wide">
            How to read a track
          </h2>
          <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {READING.map((r) => (
              <div key={r.term} className="flex flex-col gap-2">
                <dt className="flex items-center gap-3 font-medium">
                  {r.mark}
                  {r.term}
                </dt>
                <dd className="text-ink-2">{r.detail}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mx-auto mt-24 grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <h2 className="text-2xl font-semibold tracking-tight wide">
            Connect with one command
          </h2>
          <div className="flex min-w-0 flex-col gap-8">
            <CliCommand origin={origin} />
            <ol className="grid gap-8 sm:grid-cols-3">
              {[
                [
                  "Run it in a terminal",
                  "It finds Claude Code and Codex on your computer and opens prxmpt in your browser.",
                ],
                [
                  "Approve in the browser",
                  "Sign in with GitHub, pick a handle and confirm the code your terminal shows.",
                ],
                [
                  "See your year",
                  "Your local history fills in the track as daily counts. New days show up within a minute.",
                ],
              ].map(([title, body], i) => (
                <li key={title} className="flex flex-col gap-2">
                  <span className="text-sm text-ink-3 tabular-nums">
                    Step {i + 1}
                  </span>
                  <h3 className="font-medium">{title}</h3>
                  <p className="text-ink-2">{body}</p>
                </li>
              ))}
            </ol>
            <details className="border-t border-line pt-4">
              <summary className="cursor-pointer text-sm font-medium text-ink-2 hover:text-ink">
                Advanced: set it up by hand
              </summary>
              <div className="mt-4 flex flex-col gap-4 text-sm text-ink-2">
                <p>
                  Create a token in settings, then give Claude Code these
                  environment variables in your shell profile or in the env
                  block of ~/.claude/settings.json.
                </p>
                <CodeBlock
                  variants={[
                    {
                      label: "Shell profile",
                      code: shellExports({ origin, token: "<token>" }),
                    },
                  ]}
                />
              </div>
            </details>
          </div>
        </section>

        <section className="mx-auto mt-24 grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <h2 className="text-2xl font-semibold tracking-tight wide">
            Only counts are kept
          </h2>
          <div className="flex max-w-2xl flex-col gap-4 text-ink-2">
            <p>
              The server stores per-day counts for each tool: prompts, sessions,
              active minutes, tool calls, tokens and model names. Prompt text,
              responses, tool input, commands and file contents are dropped
              before anything is saved, even if your exporter sends them.
            </p>
            <p>
              Activity comes from your own machine, so a track shows what its
              owner sent. Every profile and badge says so.{" "}
              <Link
                href="/privacy"
                className="text-accent underline underline-offset-2"
              >
                Read what is stored
              </Link>
            </p>
          </div>
        </section>

        <section
          id="scoring"
          className="mx-auto mt-24 grid max-w-6xl scroll-mt-8 gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
        >
          <h2 className="text-2xl font-semibold tracking-tight wide">
            How a day is scored
          </h2>
          <div className="min-w-0">
            <p className="max-w-2xl text-ink-2">
              Each signal is weighted and summed across your tools. A day of
              quick one-line prompts scores below a single real agent session.
              Days under {ACTIVE_POINTS_THRESHOLD} points are drawn faint and
              don&apos;t count toward a streak.
            </p>
            <div className="mt-8 overflow-x-auto">
              <table className="w-full min-w-[34rem] text-left text-sm">
                <thead className="text-xs text-ink-3">
                  <tr className="border-b border-line">
                    <th className="py-2 pr-6 font-normal">Signal</th>
                    <th className="py-2 pr-6 font-normal">What counts</th>
                    <th className="py-2 pr-6 text-right font-normal">
                      Points each
                    </th>
                    <th className="py-2 text-right font-normal">Daily cap</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {SIGNAL_ROWS.map(({ signal, what }) => (
                    <tr
                      key={signal}
                      className="h-11 border-b border-line last:border-0"
                    >
                      <td className="pr-6 font-mono text-xs">{signal}</td>
                      <td className="pr-6 text-ink-2">{what}</td>
                      <td className="pr-6 text-right">{WEIGHTS[signal]}</td>
                      <td className="text-right text-ink-2">
                        {CAPS[signal] ?? "None"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-6 font-mono text-xs text-ink-3">
              score = log2(1 + points)
            </p>
          </div>
        </section>
      </main>
    </>
  );
}
