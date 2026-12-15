"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

import { buttonPrimary, input } from "~/app/_components/ui";
import { api } from "~/trpc/react";

const browserTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const noSubscribe = () => () => undefined;

export function OnboardingForm({
  timezones,
  host,
  next,
}: {
  timezones: string[];
  host: string;
  /** Where to go after saving; settings unless coming from the device page. */
  next: string | null;
}) {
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
    onSuccess: () => router.push(next ?? "/settings"),
  });
  const error =
    save.error?.data?.zodError?.fieldErrors.handle?.[0] ?? save.error?.message;

  return (
    <form
      className="mt-10 flex flex-col gap-8"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate({ handle, timezone });
      }}
    >
      <div className="flex flex-col gap-2">
        <label htmlFor="handle" className="text-sm font-medium">
          Handle
        </label>
        <div className="flex items-center rounded-lg border border-line-strong bg-card focus-within:border-accent focus-within:outline-2 focus-within:outline-accent/30">
          <span className="shrink-0 pl-3 text-sm text-ink-3">{host}/</span>
          <input
            id="handle"
            aria-describedby="handle-hint"
            className="h-11 w-full min-w-0 rounded-lg bg-transparent pr-3 text-sm outline-none"
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            required
          />
        </div>
        <p id="handle-hint" className="text-xs text-ink-3">
          Lowercase letters, digits and single hyphens
        </p>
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
