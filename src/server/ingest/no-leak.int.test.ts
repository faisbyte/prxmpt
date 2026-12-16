// Proves that payload content never reaches the database, the app's own
// OpenTelemetry spans, or its logs, including on error paths.

import { gzipSync } from "node:zlib";

import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { POST as postLogs } from "~/app/api/otlp/v1/logs/route";
import { dumpAllRows, resetDb } from "../../../tests/helpers/db";
import { createUser } from "../../../tests/helpers/fixtures";
import { codexLogsPayload, logsPayload } from "../../../tests/helpers/otlp";
import { setUpLeakCapture } from "../../../tests/helpers/leaks";
import { callerFor } from "../../../tests/helpers/trpc";

import * as store from "./store";

vi.mock("./store", async (importOriginal) => {
  const actual = await importOriginal<typeof store>();
  return { ...actual, storeEvents: vi.fn(actual.storeEvents) };
});

const MARK = "LEAK-CANARY-c41d";
const T = "2026-03-10T09:15:00.000Z";

const captured = setUpLeakCapture();

beforeEach(async () => {
  await resetDb();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-03-11T00:00:00.000Z"));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function token() {
  const user = await createUser();
  return (await callerFor(user.id).tokens.create({ name: "t" })).token;
}

const post = (
  body: BodyInit,
  tok: string,
  headers: Record<string, string> = {},
) =>
  postLogs(
    new Request("http://localhost/api/otlp/v1/logs", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${tok}`,
        ...headers,
      },
      body,
    }),
  );

const leakyPayload = () =>
  JSON.stringify(
    logsPayload([
      {
        name: "user_prompt",
        timestamp: T,
        sequence: 0,
        attributes: {
          prompt_length: 80,
          prompt: `${MARK} please refactor`,
          prompt_text: MARK,
        },
      },
      {
        name: "tool_result",
        timestamp: T,
        sequence: 1,
        attributes: {
          tool_input: `cat ${MARK}.env`,
          tool_parameters: MARK,
          error: MARK,
        },
      },
    ]),
  );

function expectNoLeak() {
  const spans = captured.spans();
  expect(spans).toContain("otlp.ingest"); // the exporter did capture our span
  expect(spans).not.toContain(MARK);
  expect(captured.output()).not.toContain(MARK);
}

test("a normal batch leaks nothing into the DB, spans or logs", async () => {
  const res = await post(leakyPayload(), await token());
  expect(res.status).toBe(200);
  expect(await dumpAllRows()).not.toContain(MARK);
  expectNoLeak();
});

test("a Codex batch leaks nothing, though it carries arguments, output and an email", async () => {
  const account = { "user.email": `${MARK}@example.com` };
  const body = codexLogsPayload([
    {
      name: "user_prompt",
      timestamp: T,
      attributes: { ...account, prompt_length: "80", prompt: MARK },
    },
    {
      name: "tool_result",
      timestamp: T,
      attributes: {
        ...account,
        call_id: "call_1",
        arguments: `{"cmd":"cat ${MARK}.env"}`,
        output: MARK,
        agent_name: MARK,
        mcp_server: MARK,
      },
    },
    {
      name: "sse_event",
      timestamp: T,
      attributes: {
        "event.kind": "response.completed",
        input_token_count: "10",
        output_token_count: "1",
        "error.message": MARK,
      },
    },
  ]);
  const res = await post(JSON.stringify(body), await token());
  expect(res.status).toBe(200);
  const rows = await dumpAllRows();
  expect(rows).toContain("gpt-5-codex"); // the batch was counted
  expect(rows).not.toContain(MARK);
  expectNoLeak();
});

test("invalid JSON quoting prompt text leaks nothing", async () => {
  // Node's JSON.parse error message quotes the input it failed on.
  const res = await post(`{"prompt": "${MARK}" oops`, await token());
  expect(res.status).toBe(400);
  expect(await res.text()).not.toContain(MARK);
  expectNoLeak();
});

test("a corrupt gzip body leaks nothing", async () => {
  const zipped = gzipSync(leakyPayload());
  const corrupt = new Uint8Array(zipped.subarray(0, zipped.length - 8));
  const res = await post(corrupt, await token(), {
    "content-encoding": "gzip",
  });
  expect(res.status).toBe(400);
  expectNoLeak();
});

test("a database error whose message quotes payload values leaks nothing", async () => {
  // Drizzle's "Failed query" errors include bound parameters.
  vi.mocked(store.storeEvents).mockRejectedValueOnce(
    new Error(`Failed query: insert ... params: ${MARK}`),
  );
  const res = await post(leakyPayload(), await token());
  expect(res.status).toBe(500);
  expect(await res.text()).not.toContain(MARK);
  expect(captured.output()).toContain("OTLP ingest failed"); // the error path did log
  expectNoLeak();
});
