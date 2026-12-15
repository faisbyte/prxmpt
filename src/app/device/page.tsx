import { TRPCError } from "@trpc/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import {
  buttonPrimary,
  input,
  Page,
  PageTitle,
  SiteHeader,
} from "~/app/_components/ui";
import { NPX_COMMAND } from "~/lib/cli-constants";
import { formatUserCode, parseUserCode } from "~/lib/user-code";
import { auth, signIn } from "~/server/auth";
import { api } from "~/trpc/server";

import { DeviceApproval } from "./device-approval";

export const metadata: Metadata = { title: "Connect a computer" };

type Props = { searchParams: Promise<{ code?: string }> };

function Code({ code }: { code: string }) {
  return (
    <p
      data-testid="user-code"
      className="font-mono text-3xl tracking-[0.2em] tabular-nums sm:text-4xl"
    >
      {code}
    </p>
  );
}

const lookup = async (userCode: string) => {
  try {
    return await api.device.lookup({ userCode });
  } catch (e) {
    if (e instanceof TRPCError && e.code === "NOT_FOUND") return null;
    throw e;
  }
};

/** Where `prxmpt login` sends people to approve the code in their terminal. */
export default async function DevicePage({ searchParams }: Props) {
  const raw = (await searchParams).code;
  const parsed = raw ? parseUserCode(raw) : null;
  const shown = parsed ? formatUserCode(parsed) : null;

  let body: React.ReactNode;
  if (!shown) {
    body = (
      <form action="/device" className="mt-8 flex flex-col gap-3">
        <label htmlFor="code" className="text-sm font-medium">
          Code from your terminal
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="code"
            name="code"
            className={`${input} font-mono uppercase sm:max-w-56`}
            placeholder="XXXX-XXXX"
            autoComplete="off"
            spellCheck={false}
            required
          />
          <button type="submit" className={buttonPrimary}>
            Continue
          </button>
        </div>
        {raw && (
          <p role="alert" className="text-sm text-negative">
            That isn&apos;t a code prxmpt shows. Check it against your terminal.
          </p>
        )}
      </form>
    );
  } else if (!(await auth())) {
    body = (
      <div className="mt-8 flex flex-col gap-6">
        <Code code={shown} />
        <p className="text-ink-2">
          Sign in to approve this code. New here? You choose a handle first.
        </p>
        <form
          action={async () => {
            "use server";
            await signIn("github", { redirectTo: `/device?code=${shown}` });
          }}
        >
          <button type="submit" className={buttonPrimary}>
            Sign in with GitHub to continue
          </button>
        </form>
      </div>
    );
  } else {
    const me = await api.user.me();
    if (!me.handle) {
      redirect(
        `/onboarding?next=${encodeURIComponent(`/device?code=${shown}`)}`,
      );
    }
    const pending = await lookup(parsed!);
    body = pending ? (
      <div className="mt-8 flex flex-col gap-6">
        <Code code={shown} />
        <p className="text-ink-2">
          <span className="font-medium text-ink">
            prxmpt CLI on {pending.deviceName}
          </span>{" "}
          wants a token to send daily activity counts to{" "}
          <span className="font-medium text-ink">@{me.handle}</span>. Approve
          only if you just ran {NPX_COMMAND} on that computer and its terminal
          shows this code.
        </p>
        <DeviceApproval userCode={shown} />
      </div>
    ) : (
      <p className="mt-8 text-ink-2">
        This code has expired or was already used. Run {NPX_COMMAND} login again
        for a new one.
      </p>
    );
  }

  return (
    <>
      <SiteHeader />
      <Page narrow>
        <PageTitle lead="The prxmpt CLI connects Claude Code and Codex on your computer to your profile.">
          Connect a computer
        </PageTitle>
        {body}
      </Page>
    </>
  );
}
