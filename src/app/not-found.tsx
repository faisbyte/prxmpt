import Link from "next/link";

import {
  buttonSecondary,
  Page,
  PageTitle,
  SiteHeader,
} from "~/app/_components/ui";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <Page narrow>
        <PageTitle lead="There is no public track at this address. The profile may be private, or the handle may have changed.">
          Nothing on this track
        </PageTitle>
        <Link href="/" className={`${buttonSecondary} mt-8`}>
          Go to the home page
        </Link>
      </Page>
    </>
  );
}
