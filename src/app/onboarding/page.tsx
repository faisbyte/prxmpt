import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SiteHeader } from "~/app/_components/ui";
import { requireSignedIn } from "~/server/auth/guards";

import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Choose a handle" };

export default async function OnboardingPage() {
  const me = await requireSignedIn();
  if (me.handle) redirect("/settings");

  const timezones = ["UTC", ...Intl.supportedValuesOf("timeZone")];

  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-md px-6 py-16">
        <h1 className="text-3xl font-medium tracking-tight">Choose a handle</h1>
        <p className="mt-2 text-sm text-ink-2">
          Your graph will live at this address. The time zone decides where one
          day ends and the next begins.
        </p>
        <OnboardingForm timezones={timezones} />
      </main>
    </>
  );
}
