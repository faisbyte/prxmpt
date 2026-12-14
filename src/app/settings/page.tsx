import type { Metadata } from "next";

import { SiteHeader } from "~/app/_components/ui";
import { requireProfile } from "~/server/auth/guards";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const me = await requireProfile();

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-6 py-12">
        <h1 className="text-3xl font-medium tracking-tight">Settings</h1>
        <p className="mt-2 font-mono text-sm text-ink-2">@{me.handle}</p>
      </main>
    </>
  );
}
