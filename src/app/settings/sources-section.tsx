"use client";

import { useState } from "react";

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
    return <p className="text-sm text-ink-2">No data yet.</p>;
  }

  return (
    <ul className="flex flex-col">
      {sources.data.map((s) => {
        const tag = sourceTag(s.kind);
        return (
          <li
            key={s.id}
            className="flex min-h-12 items-center justify-between gap-4 border-b border-line py-2 last:border-0"
          >
            <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-3">
              <span className="font-mono text-sm">{tag}</span>
              <span className="text-xs text-ink-3">
                {s.lastSyncedAt
                  ? `Last data ${s.lastSyncedAt.toISOString().slice(0, 16).replace("T", " ")} UTC`
                  : "No data yet"}
              </span>
            </div>
            {confirming === s.id ? (
              <div className="flex shrink-0 flex-wrap justify-end gap-2">
                <button
                  type="button"
                  className="h-8 rounded-md px-3 text-xs font-medium text-ink-2 hover:bg-raised"
                  onClick={() => setConfirming(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="h-8 rounded-md bg-negative px-3 text-xs font-medium text-white transition-colors duration-150 ease-out hover:bg-negative/90"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate({ id: s.id })}
                >
                  Delete {tag} and its history
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="h-8 shrink-0 rounded-md px-3 text-xs font-medium text-ink-2 transition-colors duration-150 ease-out hover:bg-raised hover:text-negative"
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
