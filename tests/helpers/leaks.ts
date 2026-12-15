// Captures the app's spans, console output and anything written straight to
// stdout or stderr, to prove what never appears in them. Call setUpLeakCapture() at the top of a test file.

import { trace } from "@opentelemetry/api";
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
} from "@opentelemetry/sdk-trace-base";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";

export function setUpLeakCapture() {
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

  beforeEach(() => {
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
  });
  afterEach(() => vi.restoreAllMocks());

  return {
    spans: () =>
      exporter
        .getFinishedSpans()
        .map((s) =>
          JSON.stringify({
            name: s.name,
            attributes: s.attributes,
            events: s.events,
            status: s.status,
          }),
        )
        .join("\n"),
    output: () => output.join("\n"),
  };
}
