import Link from "next/link";

import { navLink, Page, PageTitle, SiteHeader } from "~/app/_components/ui";
import { requireProfile } from "~/server/auth/guards";

import { SettingsNav } from "./settings-nav";

export default async function SettingsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const me = await requireProfile();
  return (
    <>
      <SiteHeader>
        <Link href={`/${me.handle}`} className={navLink}>
          Your profile
        </Link>
      </SiteHeader>
      <Page>
        <PageTitle>Settings</PageTitle>
        <p className="mt-2 text-sm text-ink-2">@{me.handle}</p>
        <div className="mt-8 grid gap-8 md:mt-12 md:grid-cols-[11rem_minmax(0,1fr)] md:gap-12">
          <SettingsNav />
          <div className="min-w-0">{children}</div>
        </div>
      </Page>
    </>
  );
}
