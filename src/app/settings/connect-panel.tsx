"use client";

import { useState } from "react";

import { CodeBlock } from "~/app/_components/code-block";
import { settingsJson, shellExports } from "~/lib/setup";

import { TokensSection } from "./tokens-section";

export function ConnectPanel({ origin }: { origin: string }) {
  const [token, setToken] = useState<string | null>(null);
  const options = { origin, token: token ?? "<token>" };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">
          <span className="mr-2 font-mono text-ink-3">1</span>Create a token
        </h3>
        <TokensSection onCreated={setToken} />
      </div>
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-medium">
          <span className="mr-2 font-mono text-ink-3">2</span>Give Claude Code
          the exporter settings
        </h3>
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
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-medium">
          <span className="mr-2 font-mono text-ink-3">3</span>Start a new Claude
          Code session
        </h3>
        <p className="text-sm text-ink-2">
          Logs export every few seconds and metrics every minute. The source
          appears below once the first batch arrives.
        </p>
      </div>
    </div>
  );
}
