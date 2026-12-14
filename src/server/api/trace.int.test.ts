// The tRPC layer's own telemetry: one span per procedure call, carrying the
// path, type and outcome, never the input or an error message.

import { trace } from "@opentelemetry/api";
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-base";
import { TRPCError } from "@trpc/server";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  test,
  vi,
} from "vitest";

import { resetDb } from "../../../tests/helpers/db";
import { createUser } from "../../../tests/helpers/fixtures";
import { callerFor } from "../../../tests/helpers/trpc";

import { logTrpcError } from "./trpc";

const MARK = "LEAK-CANARY-7e02";
const exporter = new InMemorySpanExporter();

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
});
afterEach(() => vi.restoreAllMocks());

const spans = () => exporter.getFinishedSpans();

test("each procedure call gets a span named after its path", async () => {
  const user = await createUser();
  await callerFor(user.id).tokens.list();

  expect(spans().map((s) => s.name)).toEqual(["trpc tokens.list"]);
  expect(spans()[0]!.attributes).toEqual({
    "rpc.system": "trpc",
    "rpc.method": "tokens.list",
    "trpc.type": "query",
  });
  expect(spans()[0]!.status.code).not.toBe(2); // not ERROR
});

test("a rejected input is traced by code, without the input", async () => {
  const user = await createUser();
  await expect(
    callerFor(user.id).user.setProfile({
      handle: `${MARK}!`,
      timezone: `Mars/${MARK}`,
    }),
  ).rejects.toThrow();

  const [span] = spans();
  expect(span!.name).toBe("trpc user.setProfile");
  expect(span!.attributes["trpc.code"]).toBe("BAD_REQUEST");
  expect(span!.status).toEqual({ code: 2, message: "BAD_REQUEST" });
  expect(
    JSON.stringify(spans().map((s) => [s.attributes, s.events, s.status])),
  ).not.toContain(MARK);
});

test("a signed-out call to a protected procedure is traced as UNAUTHORIZED", async () => {
  await expect(callerFor(null).tokens.list()).rejects.toThrow();
  expect(spans()[0]!.attributes["trpc.code"]).toBe("UNAUTHORIZED");
});

test("failed calls are logged by path and code, without the error message", () => {
  const output: string[] = [];
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    output.push(args.map((a) => JSON.stringify(a) ?? String(a)).join(" "));
  });
  const cause = Object.assign(
    new Error(`Failed query: insert ... params: ${MARK}`),
    {
      code: "23505",
    },
  );

  logTrpcError({
    path: "tokens.create",
    error: new TRPCError({ code: "INTERNAL_SERVER_ERROR", cause }),
  });

  expect(output).toHaveLength(1);
  expect(output[0]).toContain("tokens.create");
  expect(output[0]).toContain("INTERNAL_SERVER_ERROR");
  expect(output[0]).toContain("23505");
  expect(output[0]).not.toContain(MARK);
});

test("expected client errors are not logged", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  logTrpcError({
    path: "user.setProfile",
    error: new TRPCError({ code: "CONFLICT" }),
  });
  expect(error).not.toHaveBeenCalled();
});
