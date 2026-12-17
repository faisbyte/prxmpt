import Link from "next/link";

import { CliCommand } from "~/app/_components/cli-command";
import { CodeBlock } from "~/app/_components/code-block";
import { CopyButton } from "~/app/_components/copy-button";
import { buttonPrimary, navLink, SiteHeader } from "~/app/_components/ui";
import { YearScroll } from "~/app/_components/year-scroll";
import { localDateOf } from "~/lib/dates";
import { cliCommand, shellExports } from "~/lib/setup";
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

/** One row per step: what you do, then what prxmpt does. */
const STEPS = [
  {
    you: "Run it in a terminal",
    detail: "On any computer where you use Claude Code or Codex.",
    prxmpt:
      "The command finds Claude Code and Codex on your computer and opens prxmpt in your browser.",
  },
  {
    you: "Approve in the browser",
    detail:
      "Sign in with GitHub, pick a handle and confirm the code your terminal shows.",
    prxmpt:
      "The command shows you the change to each tool's settings, then connects it with a token for this computer.",
  },
  {
    you: "See your year",
    detail: "Scroll it, link to it, or put the badge in a README.",
    prxmpt:
      "Your local history fills in as daily counts. New days show up within a minute.",
  },
];

const DROPPED = [
  "Prompt text",
  "Responses",
  "Tool input",
  "Commands",
  "File contents",
];
/** What reaches the threshold with nothing else that day. */
const ENOUGH = [
  {
    side: "you",
    signal: "prompts_substantive",
    what: `prompts of ${SUBSTANTIVE_PROMPT_MIN_LENGTH} characters or more`,
  },
  { side: "you", signal: "prompts_short", what: "shorter prompts" },
  { side: "agents", signal: "agent_sessions", what: "agent session" },
  { side: "agents", signal: "agent_active_min", what: "active minutes" },
  { side: "agents", signal: "tool_calls", what: "tool calls" },
] as const;

/** The setup command as large as the page allows. */
function BigCommand({ command }: { command: string }) {
  return (
    <div className="relative mt-10 bg-raised lg:mt-16">
      <div
        tabIndex={0}
        role="group"
        aria-label="The setup command"
        className="@container overflow-x-auto p-4 focus-visible:outline-2 focus-visible:outline-accent lg:px-10 lg:py-8"
      >
        <pre
          className="font-mono leading-tight font-medium tracking-[-0.03em]"
          style={{
            fontSize: `clamp(1.25rem, calc(100cqi / ${(command.length * 0.585).toFixed(2)}), 7.5rem)`,
          }}
        >
          {command}
        </pre>
      </div>
      <div className="px-0 pb-2 lg:px-6 lg:pb-4">
        <CopyButton text={command} label="Copy the command" />
      </div>
    </div>
  );
}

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
        <div className="column">
          <h1 className="hero sides">
            <span className="hero-you">
              Your year{" "}
              <span className="hero-break">
                in <span className="text-you">prompts</span>
              </span>
            </span>{" "}
            <span className="hero-agents">
              and agent <span className="hero-break text-agents">minutes</span>
            </span>
          </h1>

          <YearScroll
            today={example.today}
            days={example.days}
            label="Example year of activity by day"
            caption="Example year, generated demo data"
            skipTo="connect"
          >
            <div className="hero-aside">
              <p className="text-lg leading-snug text-pretty lg:text-xl lg:leading-snug">
                prxmpt draws a year of your AI work along one line, a bar for
                each day. It reads telemetry from Claude Code and Codex and
                keeps daily counts, never your prompts.
              </p>
              <div>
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
              </div>
              <CliCommand origin={origin} />
            </div>
          </YearScroll>
        </div>

        <div className="column">
          <div className="after">
            <section id="connect">
              <h2 className="sides text-5xl display lg:text-[min(6.1vw,7rem)]">
                <span className="lg:pr-[0.14em] lg:text-right">
                  Connect with
                </span>{" "}
                <span className="whitespace-nowrap lg:pl-[0.12em]">
                  one command
                </span>
              </h2>
              <BigCommand command={cliCommand(origin)} />
              <ol className="lg:mt-6">
                {STEPS.map((s) => (
                  <li key={s.you} className="sides pt-10 lg:pt-12">
                    <div className="lg:pr-10 lg:text-right">
                      <h3 className="text-3xl leading-none font-semibold tracking-[-0.035em] lg:text-5xl">
                        {s.you}
                      </h3>
                      <p className="mt-3 text-ink-2 lg:ml-auto lg:max-w-sm">
                        {s.detail}
                      </p>
                    </div>
                    <p className="mt-3 max-w-md text-lg leading-snug lg:mt-0 lg:pl-10 lg:text-2xl lg:leading-snug">
                      {s.prxmpt}
                    </p>
                  </li>
                ))}
              </ol>
              <details className="mt-12 max-w-xl">
                <summary className="cursor-pointer font-medium focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent">
                  Advanced: set it up by hand
                </summary>
                <div className="mt-4 flex flex-col gap-4 text-ink-2">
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
            </section>

            <section>
              <div className="sides">
                <div className="max-lg:mt-10 max-lg:hidden" />
                <h2 className="text-5xl display lg:pl-10 lg:text-[min(6.6vw,7rem)]">
                  Only counts are kept
                </h2>
              </div>
              <div className="sides mt-8 lg:mt-12">
                <div className="lg:pr-10 lg:text-right">
                  <h3 className="text-lg font-semibold lg:text-xl">
                    Dropped before anything is saved
                  </h3>
                  <ul className="mt-3 text-4xl leading-[1.2] font-semibold tracking-[-0.035em] text-ink-3 line-through decoration-ink decoration-2 lg:text-6xl lg:leading-[1.2]">
                    {DROPPED.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </div>
                <div className="mt-10 lg:mt-0 lg:pl-10">
                  <h3 className="text-lg font-semibold lg:text-xl">
                    Kept for each day and tool
                  </h3>
                  <p className="mt-4 max-w-md text-xl leading-snug lg:text-2xl lg:leading-snug">
                    How many prompts, sessions, active minutes, tool calls and
                    tokens, and which models.
                  </p>
                  <p className="mt-8 max-w-sm text-ink-2">
                    Activity comes from your own machine, so a year shows what
                    its owner sent. Every profile and badge says so.{" "}
                    <Link href="/privacy" className="text-ink link">
                      Read what is stored
                    </Link>
                  </p>
                </div>
              </div>
            </section>

            <section id="scoring">
              <h2 className="text-5xl display lg:max-w-[calc(var(--spine)-2.5rem)] lg:text-[min(6.6vw,7rem)]">
                How a day is scored
              </h2>
              <p className="mt-6 max-w-md text-lg leading-snug text-ink-2 lg:mt-10">
                A day counts from {ACTIVE_POINTS_THRESHOLD} points. Any one of
                these gets there alone:
              </p>
              <ul className="sides mt-10 max-lg:grid max-lg:grid-cols-2 max-lg:gap-x-6 lg:mt-14">
                {(["you", "agents"] as const).map((side) => (
                  <li key={side}>
                    <ul className="flex flex-col gap-6 lg:gap-8">
                      {ENOUGH.filter((e) => e.side === side).map((e) => (
                        <li
                          key={e.signal}
                          className={
                            side === "you"
                              ? "lg:pr-10 lg:text-right"
                              : "lg:pl-10"
                          }
                        >
                          <span
                            className={`block text-7xl display leading-[0.8]! lg:text-[min(13vw,13rem)] ${side === "you" ? "text-you" : "text-agents"}`}
                          >
                            {Math.ceil(
                              ACTIVE_POINTS_THRESHOLD / WEIGHTS[e.signal],
                            )}
                          </span>
                          <span className="mt-2 block lg:mt-5 lg:text-xl">
                            {e.what}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
              <div className="sides mt-16 lg:mt-24">
                <div className="lg:pr-10">
                  <p className="max-w-md text-lg leading-snug text-ink-2">
                    Each signal is weighted and summed across your tools, so a
                    day of quick one-line prompts scores below a single real
                    agent session. Days under {ACTIVE_POINTS_THRESHOLD} points
                    are drawn grey and don&apos;t count toward a streak.
                  </p>
                  <p className="mt-6 font-mono text-sm text-ink-2">
                    score = log2(1 + points)
                  </p>
                </div>
                <table className="mt-10 w-full text-left lg:mt-0">
                  <thead className="text-sm text-ink-2">
                    <tr className="align-bottom">
                      <th className="pb-3 font-normal lg:pl-10">What counts</th>
                      <th className="pb-3 pl-4 text-right font-normal">
                        Points each
                      </th>
                      <th className="pb-3 pl-4 text-right font-normal">
                        Daily cap
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {SIGNAL_ROWS.map(({ signal, what }) => (
                      <tr key={signal} className="align-baseline">
                        <td className="py-2 lg:pl-10">
                          {what}
                          <span className="mt-0.5 block font-mono text-xs text-ink-2">
                            {signal}
                          </span>
                        </td>
                        <td className="py-2 pl-4 text-right text-xl font-semibold">
                          {WEIGHTS[signal]}
                        </td>
                        <td className="py-2 pl-4 text-right text-ink-2">
                          {CAPS[signal] ?? "None"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      </main>
    </>
  );
}
