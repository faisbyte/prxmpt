"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

import { buttonPrimary, input } from "~/app/_components/ui";
import { api } from "~/trpc/react";

const browserTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const noSubscribe = () => () => undefined;

export function OnboardingForm({ timezones }: { timezones: string[] }) {
  const router = useRouter();
  const detected = useSyncExternalStore(
    noSubscribe,
    browserTimezone,
    () => null,
  );
  const [handle, setHandle] = useState("");
  const [chosenTimezone, setChosenTimezone] = useState<string | null>(null);
  const timezone =
    chosenTimezone ??
    (detected && timezones.includes(detected) ? detected : "UTC");

  const save = api.user.setProfile.useMutation({
    onSuccess: () => router.push("/settings"),
  });
  const error =
    save.error?.data?.zodError?.fieldErrors.handle?.[0] ?? save.error?.message;

  return (
    <form
      className="mt-8 flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate({ handle, timezone });
      }}
    >
      <div className="flex flex-col gap-2">
        <label htmlFor="handle" className="text-sm font-medium">
          Handle
        </label>
        <div className="flex items-center rounded-lg border border-line-strong bg-card focus-within:border-accent">
          <span className="pl-3 font-mono text-sm text-ink-3">aiusage/</span>
          <input
            id="handle"
            className="h-10 w-full rounded-lg bg-transparent pr-3 font-mono text-sm outline-none"
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            required
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-negative">
            {error}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="timezone" className="text-sm font-medium">
          Time zone
        </label>
        <select
          id="timezone"
          className={input}
          value={timezone}
          onChange={(e) => setChosenTimezone(e.target.value)}
        >
          {timezones.map((tz) => (
            <option key={tz} value={tz}>
              {tz}
            </option>
          ))}
        </select>
      </div>

      <button type="submit" className={buttonPrimary} disabled={save.isPending}>
        Save and continue
      </button>
    </form>
  );
}
