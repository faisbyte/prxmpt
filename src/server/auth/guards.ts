import "server-only";

import { redirect } from "next/navigation";

import { auth } from "~/server/auth";
import { api } from "~/trpc/server";

/** The signed-in user's profile, or a redirect to the home page. */
export async function requireSignedIn() {
  const session = await auth();
  if (!session) redirect("/");
  return api.user.me();
}

/** Like requireSignedIn, but sends users without a handle to onboarding. */
export async function requireProfile() {
  const me = await requireSignedIn();
  if (!me.handle) redirect("/onboarding");
  return { ...me, handle: me.handle };
}
