import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  buttonPrimary,
  Mark,
  Page,
  PageTitle,
  SiteHeader,
} from "~/app/_components/ui";
import { auth, signIn } from "~/server/auth";

export const metadata: Metadata = { title: "Sign in" };

type Props = { searchParams: Promise<{ error?: string }> };

export default async function SignInPage({ searchParams }: Props) {
  if (await auth()) redirect("/settings");
  const { error } = await searchParams;

  return (
    <>
      <SiteHeader />
      <Page narrow>
        <Mark className="mb-8 size-10" />
        <PageTitle lead="prxmpt uses GitHub only to know who you are. It reads your name and avatar, and nothing in your repositories.">
          Sign in
        </PageTitle>

        {error && (
          <p
            role="alert"
            className="mt-6 rounded-lg border border-negative/40 px-4 py-3 text-sm text-negative"
          >
            Sign-in didn&apos;t finish. Try again, and approve the request on
            GitHub when it asks.
          </p>
        )}

        <form
          className="mt-8"
          action={async () => {
            "use server";
            await signIn("github", { redirectTo: "/settings" });
          }}
        >
          <button type="submit" className={`${buttonPrimary} w-full sm:w-auto`}>
            Sign in with GitHub
          </button>
        </form>

        <p className="mt-8 text-sm text-ink-2">
          New here? Signing in creates your account, and you choose a handle
          next. Read{" "}
          <Link
            href="/privacy"
            className="text-accent underline underline-offset-2"
          >
            what prxmpt stores
          </Link>
          .
        </p>
      </Page>
    </>
  );
}
