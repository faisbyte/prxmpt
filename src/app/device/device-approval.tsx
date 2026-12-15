"use client";

import { useState } from "react";

import { buttonPrimary, buttonSecondary } from "~/app/_components/ui";
import { NPX_COMMAND } from "~/lib/cli-constants";
import { api } from "~/trpc/react";

/** Approve and Deny for one pending code, then the outcome. */
export function DeviceApproval({ userCode }: { userCode: string }) {
  const [outcome, setOutcome] = useState<string | null>(null);
  const decide = api.device.decide.useMutation({
    onSuccess: (_, { approve }) =>
      setOutcome(
        approve
          ? "Approved. Go back to your terminal: it carries on by itself."
          : "Denied. The terminal stops, and nothing was shared.",
      ),
    onError: () =>
      setOutcome(
        `This code has expired or was already used. Run ${NPX_COMMAND} login again for a new one.`,
      ),
  });

  if (outcome) {
    return (
      <p
        role="status"
        className="rounded-lg border border-line bg-card px-4 py-3 text-sm"
      >
        {outcome}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <button
        type="button"
        className={buttonPrimary}
        disabled={decide.isPending}
        onClick={() => decide.mutate({ userCode, approve: true })}
      >
        Approve
      </button>
      <button
        type="button"
        className={buttonSecondary}
        disabled={decide.isPending}
        onClick={() => decide.mutate({ userCode, approve: false })}
      >
        Deny
      </button>
    </div>
  );
}
