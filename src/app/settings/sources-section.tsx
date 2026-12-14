"use client";

import { useState } from "react";

import { buttonQuiet } from "~/app/_components/ui";
import { sourceTag } from "~/lib/format";
import { api } from "~/trpc/react";

export function SourcesSection() {
  const utils = api.useUtils();
  const sources = api.sources.list.useQuery();
  const [confirming, setConfirming] = useState<string | null>(null);
  const remove = api.sources.delete.useMutation({
    onSuccess: () => utils.sources.list.invalidate(),
  });

  if (!sources.data) return null;
  if (sources.data.length === 0) {
    return (
      <p className="text-sm text-ink-2">
        No data yet. Sources appear here after the first batch arrives.
      </p>
    );
  }

  return (
    <ul className="flex flex-col">
      {sources.data.map((s) => {
        const tag = sourceTag(s.kind);
        return (
          <li
            key={s.id}
            className="flex min-h-14 items-center justify-between gap-4 border-b border-line py-3 first:pt-0 last:border-0"
          >
            <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
              <span className="font-mono text-sm">{tag}</span>
              <span className="text-sm text-ink-2">
                {s.lastSyncedAt
                  ? `Last data ${s.lastSyncedAt.toISOString().slice(0, 16).replace("T", " ")} UTC`
                  : "No data yet"}
              </span>
            </div>
            {confirming === s.id ? (
              <div className="flex shrink-0 flex-wrap justify-end gap-2">
                <button
                  type="button"
                  className={buttonQuiet}
                  onClick={() => setConfirming(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="inline-flex h-8 items-center rounded-md bg-negative px-3 text-xs font-medium text-card transition-colors duration-150 ease-out hover:bg-negative/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate({ id: s.id })}
                >
                  Delete {tag} and its history
                </button>
              </div>
            ) : (
              <button
                type="button"
                className={`${buttonQuiet} hover:text-negative`}
                onClick={() => setConfirming(s.id)}
              >
                Delete
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
