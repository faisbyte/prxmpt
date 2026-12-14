"use client";

import { useState } from "react";

import { api } from "~/trpc/react";

export function VisibilityToggle({ initial }: { initial: boolean }) {
  const [isPublic, setIsPublic] = useState(initial);
  const save = api.user.setVisibility.useMutation();

  let status = "";
  if (save.isError) status = "Couldn't save. Try again.";
  else if (save.isSuccess) {
    status = isPublic
      ? "Saved. Anyone with the link can see your profile."
      : "Saved. Only you can see your profile.";
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center gap-3 text-sm">
        <input
          type="checkbox"
          className="size-4 accent-accent"
          checked={isPublic}
          disabled={save.isPending}
          onChange={(e) => {
            const next = e.target.checked;
            setIsPublic(next);
            save.mutate(
              { isPublic: next },
              { onError: () => setIsPublic(!next) },
            );
          }}
        />
        Public profile
      </label>
      <p role="status" className="min-h-5 text-xs text-ink-3">
        {status}
      </p>
    </div>
  );
}
