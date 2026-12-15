import { cliCommand } from "~/lib/setup";

import { CodeBlock } from "./code-block";

/** The one-line setup, copyable, naming this server when it isn't the default. */
export function CliCommand({ origin }: { origin: string }) {
  return (
    <CodeBlock
      testId="cli-command"
      variants={[{ label: "Terminal", code: cliCommand(origin) }]}
    />
  );
}
