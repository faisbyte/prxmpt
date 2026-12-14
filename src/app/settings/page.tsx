import type { Metadata } from "next";

import { SiteHeader } from "~/app/_components/ui";
import { requireProfile } from "~/server/auth/guards";

import { TokensSection } from "./tokens-section";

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
    <section className="border-t border-line py-8">
      <h2 className="text-base font-medium">{title}</h2>
      <p className="mt-1 text-sm text-ink-2">{description}</p>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export default async function SettingsPage() {
  const me = await requireProfile();

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-6 py-12">
        <h1 className="text-3xl font-medium tracking-tight">Settings</h1>
        <p className="mt-2 font-mono text-sm text-ink-2">@{me.handle}</p>

        <div className="mt-8">
          <Section
            title="API tokens"
            description="Your telemetry exporter sends one of these with every batch. Revoke a token to cut off the machine using it."
          >
            <TokensSection />
          </Section>
        </div>
      </main>
    </>
  );
}
