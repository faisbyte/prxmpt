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
        <PageTitle lead="There is no page or public profile here. A profile may be private, or its handle may have changed.">
          Nothing at this address
        </PageTitle>
        <Link href="/" className={`${buttonSecondary} mt-8`}>
          Go to the home page
        </Link>
      </Page>
    </>
  );
}
