import Link from "next/link";

import { Heatmap, HeatmapLegend } from "~/app/[handle]/heatmap";
import {
  buttonPrimary,
  buttonSecondary,
  SiteHeader,
} from "~/app/_components/ui";
import { localDateOf } from "~/lib/dates";
import { sampleDays } from "~/lib/sample-activity";
import { auth, signIn } from "~/server/auth";
import {
  ACTIVE_POINTS_THRESHOLD,
  CAPS,
  SUBSTANTIVE_PROMPT_MIN_LENGTH,
  WEIGHTS,
} from "~/server/scoring/config";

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

function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li className="flex flex-col gap-2">
      <span className="font-mono text-xs text-ink-3">0{n}</span>
      <h3 className="text-base font-medium">{title}</h3>
      <p className="text-sm text-ink-2">{children}</p>
    </li>
  );
}

export default async function Home() {
  const session = await auth();
  const today = localDateOf(new Date(), "UTC");

  return (
    <>
      <SiteHeader>
        {session ? (
          <Link href="/settings" className="hover:text-ink">
            Settings
          </Link>
        ) : (
          <a href="#scoring" className="hover:text-ink">
            Scoring
          </a>
        )}
      </SiteHeader>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:py-24">
          <div>
            <h1 className="text-4xl font-medium tracking-tight sm:text-5xl">
              A contribution graph for your AI work
            </h1>
            <p className="mt-5 max-w-xl text-lg text-ink-2">
              Point Claude Code&apos;s telemetry at your account and get a
              public page and a README badge that show, day by day, how much you
              prompt and run agents.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              {session ? (
                <Link href="/settings" className={buttonPrimary}>
                  Go to settings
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
              <a href="#scoring" className={buttonSecondary}>
                How scoring works
              </a>
            </div>
          </div>

          <figure className="min-w-0 rounded-2xl border border-line bg-card p-6 shadow-[0_8px_24px_rgba(0,0,0,0.06)]">
            <figcaption className="mb-4 flex items-baseline justify-between text-sm">
              <span className="text-ink-2">Example profile, last 365 days</span>
              <span className="font-mono text-xs text-ink-3">claude-code</span>
            </figcaption>
            <Heatmap today={today} days={sampleDays(today)} />
            <div className="mt-4 flex justify-end">
              <HeatmapLegend />
            </div>
          </figure>
        </section>

        <section className="border-t border-line bg-card">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <h2 className="text-2xl font-medium tracking-tight">
              Connect in a few minutes
            </h2>
            <ol className="mt-8 grid gap-8 sm:grid-cols-3">
              <Step n={1} title="Sign in and pick a handle">
                Your graph lives at your handle. The time zone you choose
                decides where each day starts.
              </Step>
              <Step n={2} title="Paste the environment variables">
                Create a token in settings and copy the exporter settings into
                your shell profile. Claude Code sends OpenTelemetry to this site
                from then on.
              </Step>
              <Step n={3} title="Work as usual">
                Activity shows up within a minute. Add the badge to your GitHub
                profile README if you like.
              </Step>
            </ol>
          </div>
        </section>

        <section className="border-t border-line">
          <div className="mx-auto grid max-w-6xl gap-8 px-6 py-16 lg:grid-cols-2">
            <div>
              <h2 className="text-2xl font-medium tracking-tight">
                Only counts are kept
              </h2>
              <p className="mt-4 text-ink-2">
                The server stores per-day counts for each tool: prompts,
                sessions, active minutes, tool calls, tokens and model names.
                Prompt text, responses, tool input, commands and file contents
                are dropped before anything is saved, even if your exporter
                sends them.
              </p>
            </div>
            <div>
              <h2 className="text-2xl font-medium tracking-tight">
                Self-reported
              </h2>
              <p className="mt-4 text-ink-2">
                Activity comes from your own machine, so a graph shows what its
                owner sent. Every profile and badge says so.
              </p>
            </div>
          </div>
        </section>

        <section
          id="scoring"
          className="scroll-mt-8 border-t border-line bg-card"
        >
          <div className="mx-auto max-w-6xl px-6 py-16">
            <h2 className="text-2xl font-medium tracking-tight">
              How a day is scored
            </h2>
            <p className="mt-4 max-w-2xl text-ink-2">
              Each signal is weighted and summed across your tools. A day of
              quick one-line prompts scores below a single real agent session.
              Days under {ACTIVE_POINTS_THRESHOLD} points stay blank, and the
              four shades are quartiles of your own active days.
            </p>
            <div className="mt-8 overflow-x-auto">
              <table className="w-full max-w-3xl text-left text-sm">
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
