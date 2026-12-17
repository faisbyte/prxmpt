import { TRPCError } from "@trpc/server";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";

import { navLink, SiteHeader } from "~/app/_components/ui";
import { plural } from "~/lib/format";
import { auth } from "~/server/auth";
import { requestOrigin } from "~/server/origin";
import { api } from "~/trpc/server";

import { ProfileView } from "./profile-view";

type Props = { params: Promise<{ handle: string }> };

const loadProfile = cache(async (handle: string) => {
  try {
    return await api.profile.byHandle({ handle });
  } catch (e) {
    if (e instanceof TRPCError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { user, stats } = await loadProfile((await params).handle);
  const streak =
    stats.currentStreak > 0
      ? `${plural(stats.currentStreak, "day")} streak`
      : "No current streak";
  return {
    title: user.name ?? `@${user.handle}`,
    description: `${streak}, ${plural(stats.activeDays365, "active day")} in the last year. A self-reported year of AI work by @${user.handle}.`,
  };
}

export default async function ProfilePage({ params }: Props) {
  const handle = (await params).handle;
  const [profile, session, origin] = await Promise.all([
    loadProfile(handle),
    auth(),
    requestOrigin(),
  ]);
  const me = session ? await api.user.me() : null;
  const isOwner = me?.handle === profile.user.handle;

  return (
    <>
      <SiteHeader>
        {session ? (
          <Link href="/settings" className={navLink}>
            Settings
          </Link>
        ) : (
          <Link href="/signin" className={navLink}>
            Make your own
          </Link>
        )}
      </SiteHeader>

      <ProfileView profile={profile} isOwner={isOwner} origin={origin} />
    </>
  );
}
