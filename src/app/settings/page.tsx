import type { Metadata } from "next";

import { CodeBlock } from "~/app/_components/code-block";
import { badgeMarkdown } from "~/lib/setup";
import { requireProfile } from "~/server/auth/guards";
import { requestOrigin } from "~/server/origin";

import { ConnectPanel } from "./connect-panel";
import { Section } from "./section";
import { VisibilityToggle } from "./visibility-toggle";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const [me, origin] = await Promise.all([requireProfile(), requestOrigin()]);
  const badge = `/badge/${me.handle}.svg`;

  return (
    <>
      <Section
        id="connect"
        title="Connect Claude Code and Codex"
        description="Run this on each computer you use. It shows every change before it makes it, and only per-day counts are kept."
      >
        <ConnectPanel origin={origin} />
      </Section>

      <Section
        id="badge"
        title="README badge"
        description="Paste this into your GitHub profile README. GitHub shows the dark version to readers on its dark theme."
      >
        <div className="flex flex-col gap-4">
          {me.isPublic ? (
            <picture>
              <source
                media="(prefers-color-scheme: dark)"
                srcSet={`${badge}?theme=dark`}
              />
              <img
                src={badge}
                alt={`Badge preview for @${me.handle}`}
                width={480}
                height={136}
                className="h-auto w-full max-w-[480px]"
              />
            </picture>
          ) : (
            <p className="text-sm text-ink-2">
              Your profile is private, so the badge is hidden too.
            </p>
          )}
          <CodeBlock
            testId="badge-snippet"
            variants={[
              {
                label: "Markdown",
                code: badgeMarkdown({ origin, handle: me.handle }),
              },
            ]}
          />
        </div>
      </Section>

      <Section
        id="visibility"
        title="Visibility"
        description="A private profile and its badge return 404 to everyone but you."
      >
        <VisibilityToggle initial={me.isPublic} />
      </Section>
    </>
  );
}
