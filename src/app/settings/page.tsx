import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";

import { CodeBlock } from "~/app/_components/code-block";
import { SiteHeader } from "~/app/_components/ui";
import { badgeMarkdown } from "~/lib/setup";
import { requireProfile } from "~/server/auth/guards";

import { ConnectPanel } from "./connect-panel";
import { SourcesSection } from "./sources-section";
import { VisibilityToggle } from "./visibility-toggle";

export const metadata: Metadata = { title: "Settings" };

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-4 border-t border-line py-10 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:gap-12">
      <div>
        <h2 className="text-base font-medium">{title}</h2>
        <p className="mt-1 text-sm text-ink-2">{description}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

/** The public origin of this request, e.g. https://example.com. */
async function requestOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto =
    h.get("x-forwarded-proto") ??
    (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export default async function SettingsPage() {
  const [me, origin] = await Promise.all([requireProfile(), requestOrigin()]);

  return (
    <>
      <SiteHeader>
        <Link href={`/${me.handle}`} className="hover:text-ink">
          Your profile
        </Link>
      </SiteHeader>
      <main className="mx-auto max-w-5xl px-6 py-12">
        <h1 className="text-3xl font-medium tracking-tight">Settings</h1>
        <p className="mt-2 font-mono text-sm text-ink-2">@{me.handle}</p>

        <div className="mt-10">
          <Section
            title="Connect Claude Code"
            description="Claude Code sends OpenTelemetry to this site with your token. Only per-day counts are kept."
          >
            <ConnectPanel origin={origin} />
          </Section>

          <Section
            title="Sources"
            description="Each tool that has sent data. Deleting one removes its history from your graph."
          >
            <SourcesSection />
          </Section>

          <Section
            title="README badge"
            description="Paste this into your GitHub profile README. GitHub shows the dark version to readers on its dark theme."
          >
            <CodeBlock
              testId="badge-snippet"
              variants={[
                {
                  label: "Markdown",
                  code: badgeMarkdown({ origin, handle: me.handle }),
                },
              ]}
            />
          </Section>

          <Section
            title="Visibility"
            description="A private profile and its badge return 404 to everyone but you."
          >
            <VisibilityToggle initial={me.isPublic} />
          </Section>
        </div>
      </main>
    </>
  );
}
