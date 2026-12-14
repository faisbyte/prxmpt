// Proves that payload content never reaches the database, the app's own
// OpenTelemetry spans, or its logs, including on error paths.

import { gzipSync } from "node:zlib";

import { trace } from "@opentelemetry/api";
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-base";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
  vi,
} from "vitest";

import { POST as postLogs } from "~/app/api/otlp/v1/logs/route";
import { dumpAllRows, resetDb } from "../../../tests/helpers/db";
import { createUser } from "../../../tests/helpers/fixtures";
import { logsPayload } from "../../../tests/helpers/otlp";
import { callerFor } from "../../../tests/helpers/trpc";

import * as store from "./store";

vi.mock("./store", async (importOriginal) => {
  const actual = await importOriginal<typeof store>();
  return { ...actual, storeEvents: vi.fn(actual.storeEvents) };
});

const MARK = "LEAK-CANARY-c41d";
const T = "2026-03-10T09:15:00.000Z";

const exporter = new InMemorySpanExporter();
let output: string[] = [];

beforeAll(() => {
  trace.setGlobalTracerProvider(
    new BasicTracerProvider({
      spanProcessors: [new SimpleSpanProcessor(exporter)],
    }),
  );
});
afterAll(() => trace.disable());

beforeEach(async () => {
  await resetDb();
  exporter.reset();
  output = [];
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      output.push(
        args
          .map((a) =>
            a instanceof Error
              ? `${a.message}\n${a.stack}`
              : (JSON.stringify(a) ?? String(a)),
          )
          .join(" "),
      );
    });
  }
  for (const stream of [process.stdout, process.stderr]) {
    const write = stream.write.bind(stream);
    vi.spyOn(stream, "write").mockImplementation(
      (chunk: string | Uint8Array, ...rest: unknown[]) => {
        output.push(String(chunk));
        return write(chunk, ...(rest as []));
      },
    );
  }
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

function spansText() {
  return exporter
    .getFinishedSpans()
    .map((s) =>
      JSON.stringify({
        name: s.name,
        attributes: s.attributes,
        events: s.events,
        status: s.status,
      }),
    )
    .join("\n");
}

function expectNoLeak() {
  const spans = spansText();
  expect(spans).toContain("otlp.ingest"); // the exporter did capture our span
  expect(spans).not.toContain(MARK);
  expect(output.join("\n")).not.toContain(MARK);
}

test("a normal batch leaks nothing into the DB, spans or logs", async () => {
  const res = await post(leakyPayload(), await token());
  expect(res.status).toBe(200);
  expect(await dumpAllRows()).not.toContain(MARK);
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
  expect(output.join("\n")).toContain("OTLP ingest failed"); // the error path did log
  expectNoLeak();
});
