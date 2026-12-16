# prxmpt

Connects Claude Code and Codex to your [prxmpt](https://prxmpt.xyz) profile and uploads daily counts from your local history.

```sh
npx @prxmpt/cli
```

With no command it signs you in, connects both tools, then uploads your history. Each step is also its own command, for example `npx @prxmpt/cli status`. Installed globally (`npm install -g @prxmpt/cli`), the command is `prxmpt`.

| Command             | What it does                                                                                          |
| ------------------- | ----------------------------------------------------------------------------------------------------- |
| `prxmpt login`      | Shows a code, opens prxmpt in your browser for you to approve it, and saves a token for this computer |
| `prxmpt connect`    | Adds prxmpt's OpenTelemetry export settings to Claude Code and Codex                                  |
| `prxmpt backfill`   | Counts your local history per day and uploads the counts                                              |
| `prxmpt status`     | Shows what's connected, when the last event arrived and today's counts                                |
| `prxmpt disconnect` | Undoes `connect`, restores your files and revokes the token                                           |

Options: `--server <url>` (default `https://prxmpt.xyz`, for a self-hosted prxmpt), `--yes` (don't ask before changing files), `--dry-run` (backfill: print what would be sent and send nothing), `--replace` (connect: replace another collector), `--no-browser`.

## What it changes on your computer

- `~/.claude/settings.json`: seven keys in the `env` block that turn on Claude Code's telemetry and send it to prxmpt. Everything else in the file is kept.
- `~/.codex/config.toml`: three settings in the `[otel]` table: the `exporter`, `tool_result` (no command output) and `log_sse_deltas` (no event per streamed chunk). Your own values for the last two are kept. They sit between `# prxmpt:start` and `# prxmpt:end` comments.
- `~/.prxmpt/`: `config.json` (what was changed, so it can be undone), `backups/` (each file as it was before), and `token` (mode 0600) when there is no system keychain.
- Your keychain: one item for the token, under the service name `prxmpt`.

`connect` shows the exact changes and asks before writing. If a tool already sends its telemetry somewhere else, such as an employer's collector, it is left alone unless you choose to replace it. Prompt logging is never turned on.

Both settings files hold the token in plain text, as the exporters need it. `disconnect` removes it, and you can revoke it any time from your prxmpt settings.

## What it sends

`backfill` reads `~/.claude/projects` and Codex's `sessions` and `archived_sessions` on your computer and sends only, per day: prompt counts, sessions, active minutes, tool calls, token counts and model names. Prompt text, responses, tool inputs, commands and file contents never leave your computer. Run `prxmpt backfill --dry-run` to see the exact upload.

After `connect`, Claude Code and Codex send their telemetry themselves as you work, and that holds more than counts. Both include your account email and tool names. Codex also includes each tool call's arguments, such as the commands it runs, and has no setting to leave them out. prxmpt drops all of it on arrival and stores only the counts. If you don't want that sent, run `npx @prxmpt/cli login` and `npx @prxmpt/cli backfill` and skip `connect`.

Days that live telemetry has already counted are skipped, so running backfill again never counts anything twice.

## Environment

- `PRXMPT_SERVER`: the server, if you don't pass `--server`. Defaults to `https://prxmpt.xyz`.
- `CLAUDE_CONFIG_DIR`, `CODEX_HOME`: used in place of `~/.claude` and `~/.codex`, as the tools themselves do.
- `PRXMPT_HOME`: used in place of `~/.prxmpt`.
- `PRXMPT_TOKEN_STORE=file`: keep the token in `~/.prxmpt/token` instead of the keychain.
- `PRXMPT_NO_BROWSER=1`: same as `--no-browser`.
