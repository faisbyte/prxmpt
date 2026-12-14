"use client";

import { useState } from "react";

import { CopyButton } from "~/app/_components/copy-button";
import { buttonPrimary, buttonQuiet, input } from "~/app/_components/ui";
import { api } from "~/trpc/react";

/** Dates render as YYYY-MM-DD in UTC so server and browser agree. */
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** The create form, and the new token once, right after it is made. */
export function CreateToken({
  onCreated,
}: {
  onCreated?: (token: string) => void;
}) {
  const utils = api.useUtils();
  const [name, setName] = useState("");
  const [newToken, setNewToken] = useState<string | null>(null);

  const create = api.tokens.create.useMutation({
    onSuccess: async ({ token }) => {
      setNewToken(token);
      setName("");
      onCreated?.(token);
      await utils.tokens.list.invalidate();
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate({ name });
        }}
      >
        <label htmlFor="token-name" className="sr-only">
          Token name
        </label>
        <input
          id="token-name"
          className={input}
          placeholder="Name, like work laptop"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={64}
          required
        />
        <button
          type="submit"
          className={buttonPrimary}
          disabled={create.isPending}
        >
          Create token
        </button>
      </form>

      {newToken && (
        <div className="rounded-xl border border-line-strong bg-card p-4">
          <p className="text-sm text-ink-2">
            Copy this token now. Only its hash is stored, so it can&apos;t be
            shown again.
          </p>
          <div className="mt-3 flex items-center gap-2">
            <code
              data-testid="new-token"
              className="min-w-0 flex-1 truncate rounded-md bg-raised px-3 py-2 font-mono text-sm"
            >
              {newToken}
            </code>
            <CopyButton text={newToken} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Every token, with when it was made and last used, and a revoke button. */
export function TokenList() {
  const utils = api.useUtils();
  const tokens = api.tokens.list.useQuery();
  const revoke = api.tokens.revoke.useMutation({
    onSuccess: () => utils.tokens.list.invalidate(),
  });

  if (!tokens.data) return null;
  if (tokens.data.length === 0) {
    return <p className="text-sm text-ink-2">No tokens yet</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[28rem] text-sm">
        <thead className="text-left text-xs text-ink-3">
          <tr className="border-b border-line">
            <th className="py-2 pr-4 font-normal">Name</th>
            <th className="py-2 pr-4 font-normal">Created</th>
            <th className="py-2 pr-4 font-normal">Last used</th>
            <th className="py-2">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {tokens.data.map((t) => (
            <tr key={t.id} className="h-12 border-b border-line last:border-0">
              <td className={`pr-4 ${t.revokedAt ? "text-ink-3" : ""}`}>
                {t.name}
              </td>
              <td className="pr-4 text-ink-2 tabular-nums">
                {isoDay(t.createdAt)}
              </td>
              <td className="pr-4 text-ink-2 tabular-nums">
                {t.lastUsedAt ? isoDay(t.lastUsedAt) : "Never used"}
              </td>
              <td className="text-right">
                {t.revokedAt ? (
                  <span className="px-3 text-xs text-ink-3">Revoked</span>
                ) : (
                  <button
                    type="button"
                    className={`${buttonQuiet} hover:text-negative`}
                    disabled={revoke.isPending}
                    onClick={() => revoke.mutate({ id: t.id })}
                  >
                    Revoke
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
