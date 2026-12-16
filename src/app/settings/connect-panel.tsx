"use client";

import Link from "next/link";
import { useState } from "react";

import { CliCommand } from "~/app/_components/cli-command";
import { CodeBlock } from "~/app/_components/code-block";
import { NPX_COMMAND } from "~/lib/cli-constants";
import { settingsJson, shellExports } from "~/lib/setup";

import { CreateToken } from "./tokens-section";

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h3 className="flex items-center gap-3 font-medium">
      <span
        aria-hidden
        className="inline-flex size-6 items-center justify-center rounded-full border border-line-strong text-xs text-ink-2 tabular-nums"
      >
        {n}
      </span>
      {children}
    </h3>
  );
}

/** What the command changes, said before anyone runs it. */
const WHAT_IT_DOES = [
  "Signs in through your browser and keeps a token for this computer in its keychain",
  "Adds prxmpt's exporter to ~/.claude/settings.json and ~/.codex/config.toml after showing you the change, with a backup of each file",
  "Uploads daily counts from your local history. Prompt text never leaves your computer",
  "Live activity arrives with some details prxmpt drops unsaved, such as your account email and the commands Codex runs",
  `${NPX_COMMAND} disconnect undoes all of it and revokes the token`,
];

export function ConnectPanel({ origin }: { origin: string }) {
  return (
    <div className="flex flex-col gap-6">
      <CliCommand origin={origin} />
      <ul className="flex flex-col gap-2 text-sm text-ink-2">
        {WHAT_IT_DOES.map((line) => (
          <li key={line} className="flex gap-3">
            <span
              aria-hidden
              className="mt-2 h-px w-3 shrink-0 bg-line-strong"
            />
            {line}
          </li>
        ))}
      </ul>
      <details className="border-t border-line pt-4">
        <summary className="cursor-pointer text-sm font-medium text-ink-2 hover:text-ink">
          Advanced: set it up by hand
        </summary>
        <div className="mt-6">
          <ManualSetup origin={origin} />
        </div>
      </details>
    </div>
  );
}

/** Claude Code only: a token and the exporter's environment variables. */
function ManualSetup({ origin }: { origin: string }) {
  const [token, setToken] = useState<string | null>(null);
  const options = { origin, token: token ?? "<token>" };

  return (
    <ol className="flex flex-col gap-8">
      <li className="flex flex-col gap-3">
        <Step n={1}>Create a token</Step>
        <CreateToken onCreated={setToken} />
        <p className="text-sm text-ink-2">
          Lost one, or done with a machine?{" "}
          <Link
            href="/settings/tokens"
            className="text-accent underline underline-offset-2"
          >
            Manage tokens
          </Link>
        </p>
      </li>
      <li className="flex flex-col gap-3">
        <Step n={2}>Give Claude Code the exporter settings</Step>
        <p className="text-sm text-ink-2">
          Add these to your shell profile, or to the{" "}
          <code className="font-mono text-xs">env</code> block of{" "}
          <code className="font-mono text-xs">~/.claude/settings.json</code>.
          Prompt text stays off.
          {token
            ? ""
            : " Tokens are shown once, so create one above and it fills in here, or paste yours over <token>."}
        </p>
        <CodeBlock
          testId="setup-snippet"
          variants={[
            { label: "Shell profile", code: shellExports(options) },
            { label: "~/.claude/settings.json", code: settingsJson(options) },
          ]}
        />
      </li>
      <li className="flex flex-col gap-2">
        <Step n={3}>Start a new Claude Code session</Step>
        <p className="text-sm text-ink-2">
          Logs export every few seconds and metrics every minute. The source
          appears under Sources once the first batch arrives.
        </p>
      </li>
    </ol>
  );
}
