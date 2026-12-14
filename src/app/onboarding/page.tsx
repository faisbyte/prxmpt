import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Page, PageTitle, SiteHeader } from "~/app/_components/ui";
import { requireSignedIn } from "~/server/auth/guards";
import { requestOrigin } from "~/server/origin";

import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Choose a handle" };

export default async function OnboardingPage() {
  const me = await requireSignedIn();
  if (me.handle) redirect("/settings");

  const timezones = ["UTC", ...Intl.supportedValuesOf("timeZone")];
  const host = new URL(await requestOrigin()).host;

  return (
    <>
      <SiteHeader />
      <Page narrow>
        <p className="mb-3 text-sm text-ink-3">Step 1 of 2</p>
        <PageTitle lead="Your track lives at this address. The time zone decides where one day ends and the next begins.">
          Choose a handle
        </PageTitle>
        <OnboardingForm timezones={timezones} host={host} />
      </Page>
    </>
  );
}
