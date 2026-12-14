import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";

import { auth } from "~/server/auth";
import { api } from "~/trpc/server";

/** The signed-in user's profile, or a redirect to the sign-in page. */
export const requireSignedIn = cache(async () => {
  const session = await auth();
  if (!session) redirect("/signin");
  return api.user.me();
});

/** Like requireSignedIn, but sends users without a handle to onboarding. */
export async function requireProfile() {
  const me = await requireSignedIn();
  if (!me.handle) redirect("/onboarding");
  return { ...me, handle: me.handle };
}
